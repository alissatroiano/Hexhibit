// generationFailed advice must not blame the theme alone, and must match in both places.
// **Validates: Requirements 1.6, 2.6**
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FALLBACK_STRINGS, categoryMessage } from "../assets/js/teacher.js";

const ui = JSON.parse(
  readFileSync(fileURLToPath(new URL("../content/ui/teacher-ui.json", import.meta.url)), "utf8"),
);

test("generationFailed has no 'reword' advice and matches in JSON and fallback", () => {
  const json = ui.errors.categories.generationFailed;
  const fallback = FALLBACK_STRINGS.errors.categories.generationFailed;
  assert.doesNotMatch(json, /reword/i);
  assert.doesNotMatch(fallback, /reword/i);
  assert.equal(json, fallback);
  assert.equal(categoryMessage(ui, "generation-failed"), json);
});
