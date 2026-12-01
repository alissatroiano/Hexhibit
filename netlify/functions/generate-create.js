// Generation_Gateway: POST create. Validates the request, then dispatches the
// generate-room workflow. Node stdlib and platform fetch only.
// Nothing here logs the passphrase, the prompt or the token, and no limit is keyed on an IP.

import { randomBytes as nodeRandomBytes } from "node:crypto";
import { validateThemePrompt, resolveHourlyCap } from "./lib/validate.js";
import { passphrasesMatch } from "./lib/auth.js";
import { generateJobId } from "./lib/jobid.js";
import { generatedExhibitionPath } from "./lib/paths.js";
import { resolvePublicBaseUrl, buildPublicUrl } from "./lib/status.js";
import {
  listRecentRuns,
  hasActiveRun,
  countRuns,
  dispatchWorkflow,
  checkPublished,
  WINDOW_MINUTES,
} from "./lib/github.js";

export const MAX_BODY_BYTES = 4096;
export const WORKFLOW_FILE = "generate-room.yml";
export const JOB_ID_RANDOM_BYTES = 8;
export const ACTIVE_RETRY_AFTER_SECONDS = 30; // a running job: ask the caller to come back soon
const MIN_RETRY_AFTER_SECONDS = 1;
const RUN_TITLE_PREFIX = "generate-room ";

const ERROR_MESSAGES = {
  405: "method-not-allowed",
  403: "forbidden",
  413: "payload-too-large",
  400: "bad-request",
  503: "unavailable",
  401: "unauthorized",
  502: "upstream-error",
  429: "too-many-requests",
};

function respond(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

// Error bodies carry only a generic category, never input or exception text.
function fail(statusCode, extraHeaders) {
  return respond(statusCode, { error: ERROR_MESSAGES[statusCode] ?? "error" }, extraHeaders);
}

// Netlify lowercases header names; tolerate other casings for tests and local runs.
function headerValue(headers, name) {
  if (!headers || typeof headers !== "object") return undefined;
  const wanted = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) return headers[key];
  }
  return undefined;
}

function rawBody(event) {
  const body = event?.body;
  if (typeof body !== "string") return "";
  return event.isBase64Encoded ? Buffer.from(body, "base64").toString("utf8") : body;
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

// GITHUB_OWNER + GITHUB_REPO, or GITHUB_REPOSITORY as "owner/repo".
function resolveRepo(env) {
  const owner = nonEmpty(env.GITHUB_OWNER);
  const repo = nonEmpty(env.GITHUB_REPO);
  if (owner && repo) return { owner, repo };
  const combined = nonEmpty(env.GITHUB_REPOSITORY);
  if (combined) {
    const parts = combined.split("/");
    if (parts.length === 2 && parts[0] && parts[1]) return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

function siteOrigin(env) {
  const base = resolvePublicBaseUrl(env);
  if (base === null) return null;
  try {
    return new URL(base).origin;
  } catch {
    return null;
  }
}

// Seconds until the oldest run in the window ages out, so the cap frees a slot.
function secondsUntilSlotFrees(runs, nowMs) {
  const times = runs
    .map((run) => Date.parse(run?.created_at))
    .filter((t) => Number.isFinite(t));
  if (times.length === 0) return WINDOW_MINUTES * 60;
  const frees = Math.min(...times) + WINDOW_MINUTES * 60 * 1000;
  return Math.max(MIN_RETRY_AFTER_SECONDS, Math.ceil((frees - nowMs) / 1000));
}

// A succeeded run whose file is not yet reachable is still "publishing", so it counts as active.
async function hasPublishingRun(runs, baseUrl, fetchFn) {
  if (baseUrl === null) return false;
  const checks = runs
    .filter(
      (run) =>
        run &&
        run.status === "completed" &&
        run.conclusion === "success" &&
        typeof run.display_title === "string" &&
        run.display_title.startsWith(RUN_TITLE_PREFIX),
    )
    .map(async (run) => {
      const jobId = run.display_title.slice(RUN_TITLE_PREFIX.length);
      const url = buildPublicUrl(baseUrl, jobId);
      if (url === null || generatedExhibitionPath(jobId) === null) return false;
      return !(await checkPublished(url, fetchFn));
    });
  return (await Promise.all(checks)).some(Boolean);
}

/** Build the POST handler with injected dependencies. */
export function createGenerateCreateHandler({ env, fetch: fetchFn, now, randomBytes }) {
  return async function handler(event) {
    if (event?.httpMethod !== "POST") return fail(405, { Allow: "POST" });

    // Origin: required and exact. Fail closed when the site origin is not configured.
    const expectedOrigin = siteOrigin(env);
    const origin = headerValue(event.headers, "origin");
    if (expectedOrigin === null || typeof origin !== "string" || origin !== expectedOrigin) {
      return fail(403);
    }

    const text = rawBody(event);
    if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) return fail(413);

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return fail(400);
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return fail(400);
    const prompt = validateThemePrompt(parsed.themePrompt);
    if (!prompt.ok) return fail(400);

    // Missing secrets return before any comparison.
    const expectedPassphrase = nonEmpty(env.TEACHER_PASSPHRASE) === null ? null : env.TEACHER_PASSPHRASE;
    const token = nonEmpty(env.GITHUB_DISPATCH_TOKEN);
    const repo = resolveRepo(env);
    if (expectedPassphrase === null || token === null || repo === null) return fail(503);

    if (!passphrasesMatch(parsed.passphrase, expectedPassphrase)) return fail(401);

    const config = {
      owner: repo.owner,
      repo: repo.repo,
      workflowFile: WORKFLOW_FILE,
      token,
      ref: nonEmpty(env.GITHUB_REF) ?? undefined,
      fetch: fetchFn,
    };
    const nowMs = now();

    let runs;
    try {
      runs = await listRecentRuns(nowMs, config);
    } catch {
      return fail(502);
    }

    const baseUrl = resolvePublicBaseUrl(env);
    if (hasActiveRun(runs) || (await hasPublishingRun(runs, baseUrl, fetchFn))) {
      return fail(429, { "Retry-After": String(ACTIVE_RETRY_AFTER_SECONDS) });
    }

    if (countRuns(runs) >= resolveHourlyCap(env.HOURLY_CAP)) {
      return fail(429, { "Retry-After": String(secondsUntilSlotFrees(runs, nowMs)) });
    }

    const jobId = generateJobId(nowMs, randomBytes(JOB_ID_RANDOM_BYTES));
    try {
      await dispatchWorkflow(jobId, prompt.value, config);
    } catch {
      return fail(502);
    }
    return respond(202, { jobId, status: "queued" });
  };
}

// Netlify entry point wired to real globals.
export const handler = (event, context) =>
  createGenerateCreateHandler({
    env: process.env,
    fetch: globalThis.fetch,
    now: () => Date.now(),
    randomBytes: nodeRandomBytes,
  })(event, context);
