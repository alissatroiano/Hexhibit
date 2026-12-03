var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// netlify/functions/generate-create.js
var generate_create_exports = {};
__export(generate_create_exports, {
  ACTIVE_RETRY_AFTER_SECONDS: () => ACTIVE_RETRY_AFTER_SECONDS,
  JOB_ID_RANDOM_BYTES: () => JOB_ID_RANDOM_BYTES,
  MAX_BODY_BYTES: () => MAX_BODY_BYTES,
  WORKFLOW_FILE: () => WORKFLOW_FILE,
  createGenerateCreateHandler: () => createGenerateCreateHandler,
  handler: () => handler
});
module.exports = __toCommonJS(generate_create_exports);
var import_node_crypto2 = require("crypto");

// netlify/functions/lib/validate.js
var THEME_PROMPT_MAX = 500;
var JOB_ID_MAX_LENGTH = 64;
var HOURLY_CAP_MIN = 5;
var HOURLY_CAP_MAX = 10;
var HOURLY_CAP_DEFAULT = 5;
var FORBIDDEN_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
var JOB_ID_PATTERN = /^[a-z0-9-]+$/;
function validateThemePrompt(value) {
  if (typeof value !== "string") return { ok: false, reason: "not-a-string" };
  if (FORBIDDEN_CONTROL.test(value)) return { ok: false, reason: "control-character" };
  const trimmed = value.trim();
  if (trimmed.length < 1) return { ok: false, reason: "empty" };
  if (trimmed.length > THEME_PROMPT_MAX) return { ok: false, reason: "too-long" };
  return { ok: true, value: trimmed };
}
function validateJobId(value) {
  return typeof value === "string" && value.length >= 1 && value.length <= JOB_ID_MAX_LENGTH && JOB_ID_PATTERN.test(value);
}
function resolveHourlyCap(configured) {
  let num;
  if (typeof configured === "number") num = configured;
  else if (typeof configured === "string" && /^\s*\d+\s*$/.test(configured)) num = Number(configured);
  else return HOURLY_CAP_DEFAULT;
  if (!Number.isInteger(num) || num < HOURLY_CAP_MIN || num > HOURLY_CAP_MAX) {
    return HOURLY_CAP_DEFAULT;
  }
  return num;
}

// netlify/functions/lib/auth.js
var import_node_crypto = require("crypto");
function digest(value) {
  return (0, import_node_crypto.createHash)("sha256").update(value, "utf8").digest();
}
function passphrasesMatch(submitted, expected) {
  if (typeof submitted !== "string" || typeof expected !== "string") return false;
  try {
    return (0, import_node_crypto.timingSafeEqual)(digest(submitted), digest(expected));
  } catch {
    return false;
  }
}

// netlify/functions/lib/jobid.js
var QUEUED_WINDOW_MS = 2 * 60 * 1e3;
var CLOCK_SKEW_MS = 60 * 1e3;
var MIN_JOB_TIME_MS = Date.UTC(2020, 0, 1);
var MAX_JOB_TIME_MS = Date.UTC(2100, 0, 1);
function generateJobId(nowMs, randomBytes) {
  const time = Math.trunc(Number(nowMs));
  const timePart = (Number.isFinite(time) && time >= 0 ? time : 0).toString(36);
  let big = 0n;
  for (const byte of randomBytes ?? []) big = big << 8n | BigInt(byte & 255);
  return `${timePart}-${big.toString(36)}`;
}

// netlify/functions/lib/paths.js
var GENERATED_DIR = "content/generated/";
function generatedExhibitionPath(jobId) {
  return validateJobId(jobId) ? `${GENERATED_DIR}${jobId}.json` : null;
}

// netlify/functions/lib/status.js
var LOCAL_HOSTS = /* @__PURE__ */ new Set(["localhost", "127.0.0.1"]);
function resolvePublicBaseUrl(env) {
  const source = env ?? {};
  for (const key of ["PUBLIC_SITE_URL", "URL"]) {
    const value = source[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}
function buildPublicUrl(baseUrl, jobId) {
  if (typeof baseUrl !== "string" || !validateJobId(jobId)) return null;
  const path = generatedExhibitionPath(jobId);
  if (path === null) return null;
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return null;
  }
  if (base.username !== "" || base.password !== "") return null;
  const secure = base.protocol === "https:";
  const localHttp = base.protocol === "http:" && LOCAL_HOSTS.has(base.hostname);
  if (!secure && !localHttp) return null;
  return `${base.origin}/${path}`;
}

// netlify/functions/lib/github.js
var RUNS_PER_PAGE = 100;
var WINDOW_MINUTES = 60;
var API_BASE = "https://api.github.com";
var API_VERSION = "2022-11-28";
var DEFAULT_BRANCH = "main";
var ACTIVE_STATUSES = /* @__PURE__ */ new Set(["queued", "waiting", "pending", "requested", "in_progress"]);
function apiHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": API_VERSION,
    "Content-Type": "application/json"
  };
}
function workflowUrl(config, suffix) {
  const { owner, repo, workflowFile } = config;
  const parts = [owner, repo, workflowFile].map((p) => encodeURIComponent(String(p)));
  return `${API_BASE}/repos/${parts[0]}/${parts[1]}/actions/workflows/${parts[2]}/${suffix}`;
}
async function listRecentRuns(nowMs, config) {
  const since = new Date(nowMs - WINDOW_MINUTES * 60 * 1e3).toISOString();
  const params = new URLSearchParams({
    event: "workflow_dispatch",
    created: `>=${since}`,
    per_page: String(RUNS_PER_PAGE)
  });
  const url = `${workflowUrl(config, "runs")}?${params.toString()}`;
  const response = await config.fetch(url, { method: "GET", headers: apiHeaders(config.token) });
  if (!response || !response.ok) {
    throw new Error(`GitHub run list failed (HTTP ${response ? response.status : "none"})`);
  }
  const body = await response.json();
  return Array.isArray(body?.workflow_runs) ? body.workflow_runs : [];
}
function countRuns(runs) {
  return Array.isArray(runs) ? runs.length : 0;
}
function hasActiveRun(runs) {
  return Array.isArray(runs) && runs.some((run) => run && ACTIVE_STATUSES.has(run.status));
}
async function dispatchWorkflow(jobId, themePrompt, config) {
  const response = await config.fetch(workflowUrl(config, "dispatches"), {
    method: "POST",
    headers: apiHeaders(config.token),
    body: JSON.stringify({
      ref: config.branch || config.ref || DEFAULT_BRANCH,
      inputs: { job_id: jobId, theme_prompt: themePrompt }
    })
  });
  if (!response || !response.ok) {
    throw new Error(`GitHub dispatch failed (HTTP ${response ? response.status : "none"})`);
  }
}
async function checkPublished(url, fetchFn) {
  try {
    const target = new URL(url);
    target.searchParams.set("_", String(Date.now()));
    const response = await fetchFn(target.toString(), {
      method: "GET",
      headers: { "Cache-Control": "no-cache" }
    });
    return Boolean(response) && response.status === 200;
  } catch {
    return false;
  }
}

// netlify/functions/generate-create.js
var MAX_BODY_BYTES = 4096;
var WORKFLOW_FILE = "generate-room.yml";
var JOB_ID_RANDOM_BYTES = 8;
var ACTIVE_RETRY_AFTER_SECONDS = 30;
var MIN_RETRY_AFTER_SECONDS = 1;
var RUN_TITLE_PREFIX = "generate-room ";
var ERROR_MESSAGES = {
  405: "method-not-allowed",
  403: "forbidden",
  413: "payload-too-large",
  400: "bad-request",
  503: "unavailable",
  401: "unauthorized",
  502: "upstream-error",
  429: "too-many-requests"
};
function respond(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    },
    body: JSON.stringify(body)
  };
}
function fail(statusCode, extraHeaders) {
  return respond(statusCode, { error: ERROR_MESSAGES[statusCode] ?? "error" }, extraHeaders);
}
function headerValue(headers, name) {
  if (!headers || typeof headers !== "object") return void 0;
  const wanted = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) return headers[key];
  }
  return void 0;
}
function rawBody(event) {
  const body = event?.body;
  if (typeof body !== "string") return "";
  return event.isBase64Encoded ? Buffer.from(body, "base64").toString("utf8") : body;
}
function nonEmpty(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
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
function secondsUntilSlotFrees(runs, nowMs) {
  const times = runs.map((run) => Date.parse(run?.created_at)).filter((t) => Number.isFinite(t));
  if (times.length === 0) return WINDOW_MINUTES * 60;
  const frees = Math.min(...times) + WINDOW_MINUTES * 60 * 1e3;
  return Math.max(MIN_RETRY_AFTER_SECONDS, Math.ceil((frees - nowMs) / 1e3));
}
async function hasPublishingRun(runs, baseUrl, fetchFn) {
  if (baseUrl === null) return false;
  const checks = runs.filter(
    (run) => run && run.status === "completed" && run.conclusion === "success" && typeof run.display_title === "string" && run.display_title.startsWith(RUN_TITLE_PREFIX)
  ).map(async (run) => {
    const jobId = run.display_title.slice(RUN_TITLE_PREFIX.length);
    const url = buildPublicUrl(baseUrl, jobId);
    if (url === null || generatedExhibitionPath(jobId) === null) return false;
    return !await checkPublished(url, fetchFn);
  });
  return (await Promise.all(checks)).some(Boolean);
}
function createGenerateCreateHandler({ env, fetch: fetchFn, now, randomBytes }) {
  return async function handler2(event) {
    if (event?.httpMethod !== "POST") return fail(405, { Allow: "POST" });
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
      ref: nonEmpty(env.GITHUB_REF) ?? void 0,
      fetch: fetchFn
    };
    const nowMs = now();
    let runs;
    try {
      runs = await listRecentRuns(nowMs, config);
    } catch {
      return fail(502);
    }
    const baseUrl = resolvePublicBaseUrl(env);
    if (hasActiveRun(runs) || await hasPublishingRun(runs, baseUrl, fetchFn)) {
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
var handler = (event, context) => createGenerateCreateHandler({
  env: process.env,
  fetch: globalThis.fetch,
  now: () => Date.now(),
  randomBytes: import_node_crypto2.randomBytes
})(event, context);
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ACTIVE_RETRY_AFTER_SECONDS,
  JOB_ID_RANDOM_BYTES,
  MAX_BODY_BYTES,
  WORKFLOW_FILE,
  createGenerateCreateHandler,
  handler
});
//# sourceMappingURL=generate-create.js.map
