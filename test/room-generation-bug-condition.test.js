// Bug condition exploration for the Teacher's Studio room generation failure.
// Encodes the expected behavior: the catalog and published rooms never reference missing images.
// **Validates: Requirements 1.3, 1.4, 1.5**
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkExhibition } from "./helpers/exhibition-checks.js";

const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const ART_DIR = "assets/images/art/";
const works = JSON.parse(readFileSync(root("content/catalog/collection.json"), "utf8")).works;
const GENERATED = root("content/generated/");

test("any non-empty selection of catalog works references only existing image files", () => {
  fc.assert(
    fc.property(fc.subarray(works, { minLength: 1 }), (selection) => {
      for (const w of selection) {
        for (const p of [w.image, w.hauntedImage].filter((v) => v !== null && v !== undefined)) {
          assert.ok(p.startsWith(ART_DIR), p);
          assert.ok(existsSync(root(p)), `missing ${p} (work ${w.id})`);
        }
      }
    }),
    { numRuns: 200 },
  );
});

test("checkExhibition returns no problems for every file in content/generated/", () => {
  const files = existsSync(GENERATED) ? readdirSync(GENERATED).filter((f) => f.endsWith(".json")) : [];
  for (const f of files) {
    const data = JSON.parse(readFileSync(GENERATED + f, "utf8"));
    assert.deepEqual(checkExhibition(data), [], `${f} failed shared checks`);
  }
});
