// Keeps the teacher page's collection list in step with the real images, so it cannot drift silently.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const ART_DIR = "assets/images/art/";
// Escape, night and haunted files are variants of a day image, not separate works.
const VARIANT = /-(escape|night|haunted)\.[a-z]+$/i;
const IMAGE = /\.(jpe?g|png|webp)$/i;
const collection = JSON.parse(readFileSync(root("content/ui/teacher-ui.json"), "utf8")).collection;
const listed = collection.works.map((w) => w.image);
const dayImages = readdirSync(root(ART_DIR))
  .filter((f) => IMAGE.test(f) && !VARIANT.test(f))
  .map((f) => ART_DIR + f);
test("collection has a heading, intro, example themes and a no-match note", () => {
  for (const key of ["summary", "intro", "unmatchedNote"]) assert.ok(collection[key], key);
  assert.ok(collection.exampleThemes.length >= 4 && collection.exampleThemes.length <= 6);
});
test("every listed work points at an existing day image", () => {
  for (const w of collection.works) {
    assert.ok(w.title, "title");
    assert.ok(w.image.startsWith(ART_DIR) && !VARIANT.test(w.image), w.image);
    assert.ok(existsSync(root(w.image)), `missing ${w.image}`);
  }
  assert.equal(new Set(listed).size, listed.length, "duplicate image in list");
});
test("every day image is listed", () => {
  for (const img of dayImages) assert.ok(listed.includes(img), `not listed: ${img}`);
});