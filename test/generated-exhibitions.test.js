import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { checkExhibition } from "./helpers/exhibition-checks.js";

// Validates every generated exhibition directly in content/generated/ with the shared checks.
// Passes when the directory is absent, empty, or holds only .gitkeep.
const ROOT = new URL("../", import.meta.url);
const GENERATED = new URL("content/generated/", ROOT);

const listGenerated = () =>
  existsSync(GENERATED)
    ? readdirSync(GENERATED, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".json"))
        .map((e) => e.name)
    : [];

test("generated exhibitions: directory is absent, empty, or holds only valid files", () => {
  for (const file of listGenerated()) {
    const data = JSON.parse(readFileSync(new URL(file, GENERATED), "utf8"));
    assert.deepEqual(checkExhibition(data), [], `${file} failed shared checks`);
  }
});

// Negative tests use an in-memory copy of the shipped default, never the real content/generated/.
const base = () => JSON.parse(readFileSync(new URL("content/default-exhibition.json", ROOT), "utf8"));

test("negative fixture base passes the shared checks", () => {
  assert.deepEqual(checkExhibition(base()), []);
});

const mutations = {
  "missing image file": (d) => {
    d.artworks[0].image = "assets/images/art/does-not-exist-xyz.jpg";
    d.artworks[0].credit ??= "Test credit";
  },
  "missing hint": (d) => delete d.artworks[0].puzzle.hint,
  "missing nudge": (d) => delete d.artworks[0].puzzle.nudge,
  "missing explanation": (d) => delete d.artworks[0].puzzle.explanation,
  "a digit field": (d) => {
    d.artworks[0].puzzle.digit = 3;
  },
  "an emoji": (d) => {
    d.artworks[0].title = `${d.artworks[0].title} \u{1F47B}`;
  },
};

for (const [name, mutate] of Object.entries(mutations)) {
  test(`rejects an exhibition with ${name}`, () => {
    const data = base();
    mutate(data);
    assert.ok(checkExhibition(data).length > 0, `expected a problem for ${name}`);
  });
}
