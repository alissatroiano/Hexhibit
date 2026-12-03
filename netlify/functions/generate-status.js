// GET /status?job=<jobId>: report Job_Status for one generation job.
// State comes only from the GitHub run list; nothing is stored here.
// Check order: method, origin, job id, run list, run match.

import { validateJobId } from "./lib/validate.js";
import { listRecentRuns, findRunForJob, checkPublished } from "./lib/github.js";
import { resolveMissingRun } from "./lib/jobid.js";
import {
  mapRunToJobStatus,
  failureCategoryFor,
  buildPublicUrl,
  resolvePublicBaseUrl,
} from "./lib/status.js";
import { generatedExhibitionPath } from "./lib/paths.js";
import { readGithubConfig, isAllowedOrigin } from "./lib/config.js";

const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

function respond(statusCode, body, extraHeaders = {}) {
  return { statusCode, headers: { ...HEADERS, ...extraHeaders }, body: JSON.stringify(body) };
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
}

export function createHandler({ env, fetch, now }) {
  return async function handler(event) {
    if (event?.httpMethod !== "GET") return respond(405, { error: "method-not-allowed" }, { Allow: "GET" });

    const origin = headerValue(event.headers, "origin");
    if (origin !== undefined && !isAllowedOrigin(origin, env)) return respond(403, { error: "forbidden" });

    const jobId = event.queryStringParameters?.job;
    if (!validateJobId(jobId)) return respond(404, { error: "not-found" });

    const config = readGithubConfig(env);
    if (config === null) return respond(502, { error: "upstream-unavailable" });

    const nowMs = now();
    let runs;
    try {
      runs = await listRecentRuns(nowMs, { ...config, fetch });
    } catch {
      return respond(502, { error: "upstream-unavailable" });
    }

    const run = findRunForJob(runs, jobId);
    if (run === null) {
      const missing = resolveMissingRun(jobId, nowMs);
      if (missing.status === 200) return respond(200, { status: missing.jobStatus });
      return respond(404, { error: "not-found" });
    }

    // Only a completed+success run needs the reachability check. With no safe URL the
    // check is skipped and the status stays "publishing".
    let fileReachable = false;
    if (run.status === "completed" && run.conclusion === "success") {
      const url = buildPublicUrl(resolvePublicBaseUrl(env), jobId);
      if (url !== null) fileReachable = await checkPublished(url, fetch);
    }

    const status = mapRunToJobStatus(run, fileReachable);
    const body = { status };
    if (status === "succeeded") body.path = generatedExhibitionPath(jobId);
    if (status === "failed") body.failureCategory = failureCategoryFor(run.conclusion);
    return respond(200, body);
  };
}

export const handler = createHandler({
  env: process.env,
  fetch: (...args) => globalThis.fetch(...args),
  now: () => Date.now(),
});

export default handler;
