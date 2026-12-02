// Shared environment config for the Generation_Gateway functions. Node stdlib only; pure.
// Env key names: GITHUB_DISPATCH_TOKEN, GITHUB_OWNER, GITHUB_REPO, optional GITHUB_REF,
// and PUBLIC_SITE_URL / URL for the deployed site (see status.js resolvePublicBaseUrl).

import { resolvePublicBaseUrl } from "./status.js";

export const WORKFLOW_FILE = "generate-room.yml";

function read(env, key) {
  const value = env?.[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** GitHub config for run lookups, or null when a required value is missing. */
export function readGithubConfig(env) {
  const token = read(env, "GITHUB_DISPATCH_TOKEN");
  const owner = read(env, "GITHUB_OWNER");
  const repo = read(env, "GITHUB_REPO");
  if (!token || !owner || !repo) return null;
  const config = { token, owner, repo, workflowFile: WORKFLOW_FILE };
  const ref = read(env, "GITHUB_REF");
  if (ref) config.ref = ref;
  return config;
}

/**
 * True when the Origin header equals the origin of the deployed site URL.
 * Fails closed: with no usable site URL, no origin is accepted.
 */
export function isAllowedOrigin(origin, env) {
  const base = resolvePublicBaseUrl(env);
  if (typeof origin !== "string" || base === null) return false;
  try {
    return new URL(origin).origin === new URL(base).origin;
  } catch {
    return false;
  }
}
