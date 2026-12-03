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

// netlify/functions/generate-status.js
var generate_status_exports = {};
__export(generate_status_exports, {
  createHandler: () => createHandler,
  default: () => generate_status_default,
  handler: () => handler
});
module.exports = __toCommonJS(generate_status_exports);

// netlify/functions/lib/validate.js
var JOB_ID_MAX_LENGTH = 64;
var JOB_ID_PATTERN = /^[a-z0-9-]+$/;
function validateJobId(value) {
  return typeof value === "string" && value.length >= 1 && value.length <= JOB_ID_MAX_LENGTH && JOB_ID_PATTERN.test(value);
}

// netlify/functions/lib/github.js
var RUNS_PER_PAGE = 100;
var WINDOW_MINUTES = 60;
var API_BASE = "https://api.github.com";
var API_VERSION = "2022-11-28";
var RUN_TITLE_PREFIX = "generate-room ";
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
function findRunForJob(runs, jobId) {
  if (!Array.isArray(runs) || typeof jobId !== "string") return null;
  const title = RUN_TITLE_PREFIX + jobId;
  return runs.find((run) => run && run.display_title === title) ?? null;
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

// netlify/functions/lib/jobid.js
var QUEUED_WINDOW_MS = 2 * 60 * 1e3;
var CLOCK_SKEW_MS = 60 * 1e3;
var MIN_JOB_TIME_MS = Date.UTC(2020, 0, 1);
var MAX_JOB_TIME_MS = Date.UTC(2100, 0, 1);
var BASE36_PATTERN = /^[0-9a-z]+$/;
function decodeJobIdTime(jobId) {
  if (typeof jobId !== "string") return null;
  const timePart = jobId.split("-", 1)[0];
  if (!BASE36_PATTERN.test(timePart) || timePart.length > 11) return null;
  const ms = parseInt(timePart, 36);
  if (!Number.isFinite(ms) || ms < MIN_JOB_TIME_MS || ms > MAX_JOB_TIME_MS) return null;
  return ms;
}
function resolveMissingRun(jobId, nowMs) {
  const created = decodeJobIdTime(jobId);
  if (created === null) return { found: false, status: 404 };
  const age = nowMs - created;
  if (age < -CLOCK_SKEW_MS) return { found: false, status: 404 };
  if (age <= QUEUED_WINDOW_MS) return { found: false, status: 200, jobStatus: "queued" };
  return { found: false, status: 404 };
}

// netlify/functions/lib/paths.js
var GENERATED_DIR = "content/generated/";
function generatedExhibitionPath(jobId) {
  return validateJobId(jobId) ? `${GENERATED_DIR}${jobId}.json` : null;
}

// netlify/functions/lib/status.js
var LOCAL_HOSTS = /* @__PURE__ */ new Set(["localhost", "127.0.0.1"]);
function mapRunToJobStatus(run, fileReachable) {
  const status = run?.status;
  if (status === "in_progress") return "running";
  if (status === "completed") {
    if (run.conclusion === "success") return fileReachable === true ? "succeeded" : "publishing";
    return "failed";
  }
  return "queued";
}
function failureCategoryFor(conclusion) {
  if (conclusion === "timed_out") return "timed-out";
  if (conclusion === "cancelled") return "cancelled";
  return "generation-failed";
}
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

// netlify/functions/lib/config.js
var WORKFLOW_FILE = "generate-room.yml";
function read(env, key) {
  const value = env?.[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
function readGithubConfig(env) {
  const token = read(env, "GITHUB_DISPATCH_TOKEN");
  const owner = read(env, "GITHUB_OWNER");
  const repo = read(env, "GITHUB_REPO");
  if (!token || !owner || !repo) return null;
  const config = { token, owner, repo, workflowFile: WORKFLOW_FILE };
  const ref = read(env, "GITHUB_REF");
  if (ref) config.ref = ref;
  return config;
}
function isAllowedOrigin(origin, env) {
  const base = resolvePublicBaseUrl(env);
  if (typeof origin !== "string" || base === null) return false;
  try {
    return new URL(origin).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

// netlify/functions/generate-status.js
var HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
function respond(statusCode, body, extraHeaders = {}) {
  return { statusCode, headers: { ...HEADERS, ...extraHeaders }, body: JSON.stringify(body) };
}
function headerValue(headers, name) {
  if (!headers) return void 0;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key === void 0 ? void 0 : headers[key];
}
function createHandler({ env, fetch, now }) {
  return async function handler2(event) {
    if (event?.httpMethod !== "GET") return respond(405, { error: "method-not-allowed" }, { Allow: "GET" });
    const origin = headerValue(event.headers, "origin");
    if (origin !== void 0 && !isAllowedOrigin(origin, env)) return respond(403, { error: "forbidden" });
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
var handler = createHandler({
  env: process.env,
  fetch: (...args) => globalThis.fetch(...args),
  now: () => Date.now()
});
var generate_status_default = handler;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createHandler,
  handler
});
//# sourceMappingURL=generate-status.js.map
