// Pure input validators for the Generation_Gateway. Node stdlib only; no I/O.

export const THEME_PROMPT_MAX = 500;
export const JOB_ID_MAX_LENGTH = 64;
export const HOURLY_CAP_MIN = 5;
export const HOURLY_CAP_MAX = 10;
export const HOURLY_CAP_DEFAULT = 5;

// C0 controls and DEL, except "\n" (0x0a). Tabs and carriage returns are rejected
// so the prompt cannot smuggle layout tricks into the agent instruction.
const FORBIDDEN_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
const JOB_ID_PATTERN = /^[a-z0-9-]+$/;

/**
 * Accept a theme prompt whose trimmed length is 1..500 and which has no control
 * characters other than "\n". Returns the trimmed value on success.
 */
export function validateThemePrompt(value) {
  if (typeof value !== "string") return { ok: false, reason: "not-a-string" };
  if (FORBIDDEN_CONTROL.test(value)) return { ok: false, reason: "control-character" };
  const trimmed = value.trim();
  if (trimmed.length < 1) return { ok: false, reason: "empty" };
  if (trimmed.length > THEME_PROMPT_MAX) return { ok: false, reason: "too-long" };
  return { ok: true, value: trimmed };
}

/** True only for 1..64 characters of lowercase letters, digits and hyphens. */
export function validateJobId(value) {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= JOB_ID_MAX_LENGTH &&
    JOB_ID_PATTERN.test(value)
  );
}

/**
 * Resolve the configured hourly cap to an integer in 5..10. Missing, non-numeric,
 * fractional or out-of-range values give the default of 5. Numeric strings (as
 * read from environment variables) are accepted when they are plain integers.
 */
export function resolveHourlyCap(configured) {
  let num;
  if (typeof configured === "number") num = configured;
  else if (typeof configured === "string" && /^\s*\d+\s*$/.test(configured)) num = Number(configured);
  else return HOURLY_CAP_DEFAULT;
  if (!Number.isInteger(num) || num < HOURLY_CAP_MIN || num > HOURLY_CAP_MAX) {
    return HOURLY_CAP_DEFAULT;
  }
  return num;
}
