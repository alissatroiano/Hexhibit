// Path helpers for the Generation_Gateway. Node stdlib only; pure.
// The Job_Id acceptance rule lives in validate.js; this module only builds paths.

import { validateJobId } from "./validate.js";

export const GENERATED_DIR = "content/generated/";

/** `content/generated/<jobId>.json` for an accepted Job_Id, otherwise null. */
export function generatedExhibitionPath(jobId) {
  return validateJobId(jobId) ? `${GENERATED_DIR}${jobId}.json` : null;
}
