// Job_Status mapping and public URL helpers for the Generation_Gateway.
// Node stdlib only; pure.

import { validateJobId } from "./validate.js";
import { generatedExhibitionPath } from "./paths.js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Map a GitHub workflow run to a Job_Status. Total: any status string or null
 * conclusion yields one of queued, running, publishing, succeeded, failed.
 * `succeeded` needs a completed+success run AND a reachable published file.
 */
export function mapRunToJobStatus(run, fileReachable) {
  const status = run?.status;
  if (status === "in_progress") return "running";
  if (status === "completed") {
    if (run.conclusion === "success") return fileReachable === true ? "succeeded" : "publishing";
    return "failed";
  }
  // queued, waiting, pending, requested and anything unknown
  return "queued";
}

/** Failure category from the run conclusion only (never from logs or text). */
export function failureCategoryFor(conclusion) {
  if (conclusion === "timed_out") return "timed-out";
  if (conclusion === "cancelled") return "cancelled";
  return "generation-failed";
}

/**
 * Base URL used to check that a published file is reachable.
 * PUBLIC_SITE_URL wins, then Netlify's `URL` (the primary site URL).
 * DEPLOY_PRIME_URL and DEPLOY_URL are never read: they point at branch or
 * deploy-preview hosts that can serve content the production site does not.
 * Caveat: under `netlify dev`, `URL` is a local address, so the check hits
 * the local working copy instead of the deployed site. Set PUBLIC_SITE_URL
 * to test against the real site.
 */
export function resolvePublicBaseUrl(env) {
  const source = env ?? {};
  for (const key of ["PUBLIC_SITE_URL", "URL"]) {
    const value = source[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

/**
 * Absolute URL of a generated exhibition, or null when the base is unsafe or
 * the Job_Id is invalid. Only the base's origin is used, so any query,
 * fragment, path or credentials in the base are dropped.
 */
export function buildPublicUrl(baseUrl, jobId) {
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
