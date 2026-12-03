// Job_Id generation and decoding for the Generation_Gateway. Node stdlib only; pure.
// Format: base36(creation ms) + "-" + base36(random bytes). Only [a-z0-9-], so it
// always passes validateJobId. The timestamp lets the gateway tell "too new to be
// in the run list yet" from "gone".

export const QUEUED_WINDOW_MS = 2 * 60 * 1000; // a run may take this long to appear
export const CLOCK_SKEW_MS = 60 * 1000; // tolerated "future" creation time

// Sane creation-time range: 2020-01-01 .. 2100-01-01 (UTC). Anything outside is not ours.
export const MIN_JOB_TIME_MS = Date.UTC(2020, 0, 1);
export const MAX_JOB_TIME_MS = Date.UTC(2100, 0, 1);

const BASE36_PATTERN = /^[0-9a-z]+$/;

/** Build a Job_Id from a creation time (ms) and a byte sequence (Buffer/Uint8Array). */
export function generateJobId(nowMs, randomBytes) {
  const time = Math.trunc(Number(nowMs));
  const timePart = (Number.isFinite(time) && time >= 0 ? time : 0).toString(36);
  let big = 0n;
  for (const byte of randomBytes ?? []) big = (big << 8n) | BigInt(byte & 0xff);
  return `${timePart}-${big.toString(36)}`;
}

/** Creation time in ms, or null when the time part is not base36 or is out of range. */
export function decodeJobIdTime(jobId) {
  if (typeof jobId !== "string") return null;
  const timePart = jobId.split("-", 1)[0];
  // 11 base36 digits stay below 2^53, so parseInt is exact.
  if (!BASE36_PATTERN.test(timePart) || timePart.length > 11) return null;
  const ms = parseInt(timePart, 36);
  if (!Number.isFinite(ms) || ms < MIN_JOB_TIME_MS || ms > MAX_JOB_TIME_MS) return null;
  return ms;
}

/** Status for a Job_Id with no visible workflow run (Requirements 9.11 to 9.14). */
export function resolveMissingRun(jobId, nowMs) {
  const created = decodeJobIdTime(jobId);
  if (created === null) return { found: false, status: 404 };
  const age = nowMs - created;
  if (age < -CLOCK_SKEW_MS) return { found: false, status: 404 };
  if (age <= QUEUED_WINDOW_MS) return { found: false, status: 200, jobStatus: "queued" };
  return { found: false, status: 404 };
}
