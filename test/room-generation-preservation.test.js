// Preservation properties for the Teacher's Studio room generation failure fix.
// Baseline behavior observed on unfixed code that must not change.
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { failureCategoryFor, mapRunToJobStatus } from "../netlify/functions/lib/status.js";
import { checkExhibition, checkSchema } from "./helpers/exhibition-checks.js";

const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const ART_DIR = "assets/images/art/";
const CATEGORIES = ["timed-out", "cancelled", "generation-failed"];

const works = JSON.parse(readFileSync(root("content/catalog/collection.json"), "utf8")).works;
const keptWorks = works.filter((w) => existsSync(root(w.image)));
const ui = JSON.parse(readFileSync(root("content/ui/teacher-ui.json"), "utf8"));

const conclusion = fc.oneof(
  fc.constantFrom("success", "failure", "timed_out", "cancelled", "skipped", "neutral", "action_required", "stale", null, undefined),
  fc.string(),
);

test("failureCategoryFor: timeout and cancel mappings are fixed, all else is a known category", () => {
  assert.equal(failureCategoryFor("timed_out"), "timed-out");
  assert.equal(failureCategoryFor("cancelled"), "cancelled");
  fc.assert(
    fc.property(conclusion, (c) => {
      const cat = failureCategoryFor(c);
      assert.ok(CATEGORIES.includes(cat), String(cat));
      if (c === "timed_out") assert.equal(cat, "timed-out");
      else if (c === "cancelled") assert.equal(cat, "cancelled");
      else assert.equal(cat, "generation-failed");
    }),
    { numRuns: 200 },
  );
});

test("mapRunToJobStatus: completed timed-out and cancelled runs are failed, regardless of file reachability", () => {
  fc.assert(
    fc.property(fc.constantFrom("timed_out", "cancelled"), fc.constantFrom(true, false, null, undefined), (c, reachable) => {
      assert.equal(mapRunToJobStatus({ status: "completed", conclusion: c }, reachable), "failed");
    }),
  );
  assert.equal(mapRunToJobStatus({ status: "completed", conclusion: "success" }, true), "succeeded");
  assert.equal(mapRunToJobStatus({ status: "completed", conclusion: "success" }, false), "publishing");
  assert.equal(mapRunToJobStatus({ status: "in_progress" }, false), "running");
});

test("timeout and cancelled messages are unchanged", () => {
  const cats = ui.errors.categories;
  assert.equal(cats.timedOut, "The room took too long to build. Please try again, or open the default room.");
  assert.equal(cats.cancelled, "The room request was cancelled. You can start a new request at any time.");
});

test("catalog entries whose images exist keep an existing image, a credit and a valid shape", () => {
  assert.ok(keptWorks.length > 0);
  for (const id of ["moonrise", "approaching-storm", "the-bedroom", "apples"]) {
    assert.ok(keptWorks.some((w) => w.id === id), `${id} should stay in the catalog`);
  }
  fc.assert(
    fc.property(fc.subarray(keptWorks, { minLength: 1 }), (selection) => {
      for (const w of selection) {
        assert.ok(w.image.startsWith(ART_DIR) && existsSync(root(w.image)), w.id);
        if (w.hauntedImage !== null) assert.ok(w.hauntedImage.startsWith(ART_DIR) && existsSync(root(w.hauntedImage)), w.id);
        // Observed: credit is null for entries still marked needsDetails, otherwise a non-empty string.
        assert.ok(w.credit === null || (typeof w.credit === "string" && w.credit.trim() !== ""), `${w.id} credit`);
        if (!w.needsDetails) assert.ok(typeof w.credit === "string" && w.credit.trim() !== "", `${w.id} needs a credit`);
        for (const k of ["id", "title", "artist", "year", "medium", "tags", "needsDetails"]) assert.ok(k in w, `${w.id} lacks ${k}`);
        assert.ok(Array.isArray(w.tags));
      }
    }),
    { numRuns: 100 },
  );
});

test("default-exhibition.json passes checkExhibition and the schema", () => {
  const data = JSON.parse(readFileSync(root("content/default-exhibition.json"), "utf8"));
  assert.deepEqual(checkSchema(data), []);
  assert.deepEqual(checkExhibition(data), []);
});
