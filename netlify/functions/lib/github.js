// GitHub REST wrappers for the Generation_Gateway. Platform fetch only; `fetch` is
// always passed in so tests can mock it. Errors never include the token or headers.

export const RUNS_PER_PAGE = 100;
export const WINDOW_MINUTES = 60;

const API_BASE = "https://api.github.com";
const API_VERSION = "2022-11-28";
const DEFAULT_BRANCH = "main";
const RUN_TITLE_PREFIX = "generate-room ";
const ACTIVE_STATUSES = new Set(["queued", "waiting", "pending", "requested", "in_progress"]);

// Auth and content headers. The token is only ever placed here.
function apiHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": API_VERSION,
    "Content-Type": "application/json",
  };
}

function workflowUrl(config, suffix) {
  const { owner, repo, workflowFile } = config;
  const parts = [owner, repo, workflowFile].map((p) => encodeURIComponent(String(p)));
  return `${API_BASE}/repos/${parts[0]}/${parts[1]}/actions/workflows/${parts[2]}/${suffix}`;
}

/**
 * Workflow_dispatch runs created in the last WINDOW_MINUTES. One shared query serves
 * the hourly cap, the active-run check and the job lookup.
 */
export async function listRecentRuns(nowMs, config) {
  const since = new Date(nowMs - WINDOW_MINUTES * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    event: "workflow_dispatch",
    created: `>=${since}`,
    per_page: String(RUNS_PER_PAGE),
  });
  const url = `${workflowUrl(config, "runs")}?${params.toString()}`;
  const response = await config.fetch(url, { method: "GET", headers: apiHeaders(config.token) });
  if (!response || !response.ok) {
    throw new Error(`GitHub run list failed (HTTP ${response ? response.status : "none"})`);
  }
  const body = await response.json();
  return Array.isArray(body?.workflow_runs) ? body.workflow_runs : [];
}

/** The run whose display_title is exactly "generate-room <jobId>", or null. */
export function findRunForJob(runs, jobId) {
  if (!Array.isArray(runs) || typeof jobId !== "string") return null;
  const title = RUN_TITLE_PREFIX + jobId;
  return runs.find((run) => run && run.display_title === title) ?? null;
}

/** Number of runs in the list (hourly cap). */
export function countRuns(runs) {
  return Array.isArray(runs) ? runs.length : 0;
}

/** True when any run is queued or running. */
export function hasActiveRun(runs) {
  return Array.isArray(runs) && runs.some((run) => run && ACTIVE_STATUSES.has(run.status));
}

/** Start the workflow for a job. Resolves on GitHub's 204; throws a token-free error otherwise. */
export async function dispatchWorkflow(jobId, themePrompt, config) {
  const response = await config.fetch(workflowUrl(config, "dispatches"), {
    method: "POST",
    headers: apiHeaders(config.token),
    body: JSON.stringify({
      ref: config.branch || config.ref || DEFAULT_BRANCH,
      inputs: { job_id: jobId, theme_prompt: themePrompt },
    }),
  });
  if (!response || !response.ok) {
    throw new Error(`GitHub dispatch failed (HTTP ${response ? response.status : "none"})`);
  }
}

/** True only when the published file answers HTTP 200. A throwaway query defeats caches. */
export async function checkPublished(url, fetchFn) {
  try {
    const target = new URL(url);
    target.searchParams.set("_", String(Date.now()));
    const response = await fetchFn(target.toString(), {
      method: "GET",
      headers: { "Cache-Control": "no-cache" },
    });
    return Boolean(response) && response.status === 200;
  } catch {
    return false;
  }
}
