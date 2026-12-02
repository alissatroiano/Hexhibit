// Keeps the collection catalog in step with the real images, so it cannot drift silently.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const ART_DIR = "assets/images/art/";
// Escape, night and haunted files are variants of a day image, not separate works.
const VARIANT = /-(escape|night|haunted)\.[a-z]+$/i;
const IMAGE = /\.(jpe?g|png|webp)$/i;
const EMOJI = /\p{Extended_Pictographic}/u;

const catalogText = readFileSync(root("content/catalog/collection.json"), "utf8");
const catalog = JSON.parse(catalogText);
const ui = JSON.parse(readFileSync(root("content/ui/teacher-ui.json"), "utf8")).collection;
const listed = catalog.works.map((w) => w.image);
const dayImages = readdirSync(root(ART_DIR))
  .filter((f) => IMAGE.test(f) && !VARIANT.test(f))
  .map((f) => ART_DIR + f);

test("teacher-ui keeps only the collection strings, not the works or themes", () => {
  for (const key of ["summary", "intro", "unmatchedNote", "detailsPending"]) assert.ok(ui[key], key);
  assert.equal(ui.works, undefined);
  assert.equal(ui.exampleThemes, undefined);
});

test("catalog has 4 to 6 example themes", () => {
  assert.ok(catalog.exampleThemes.length >= 4 && catalog.exampleThemes.length <= 6);
});

test("catalog ids are unique and each work has the required fields", () => {
  const ids = catalog.works.map((w) => w.id);
  assert.equal(new Set(ids).size, ids.length, "duplicate id");
  for (const w of catalog.works) {
    for (const key of ["id", "title", "artist", "year", "medium", "credit", "image", "hauntedImage", "tags", "needsDetails"]) {
      assert.ok(key in w, `${w.id} lacks ${key}`);
    }
    assert.ok(Array.isArray(w.tags));
    const complete = ["artist", "year", "medium", "credit"].every((k) => typeof w[k] === "string" && w[k]);
    assert.equal(w.needsDetails, !complete, `${w.id} needsDetails disagrees with its fields`);
  }
});

test("every image and hauntedImage exists on disk", () => {
  for (const w of catalog.works) {
    assert.ok(w.image.startsWith(ART_DIR), w.image);
    assert.ok(existsSync(root(w.image)), `missing ${w.image}`);
    if (w.hauntedImage !== null) {
      assert.ok(w.hauntedImage.startsWith(ART_DIR), w.hauntedImage);
      assert.ok(existsSync(root(w.hauntedImage)), `missing ${w.hauntedImage}`);
    }
  }
});

test("haunted files are never listed as day images", () => {
  for (const w of catalog.works) assert.ok(!VARIANT.test(w.image), `variant used as day image: ${w.image}`);
});

test("every day image on disk appears exactly once", () => {
  for (const img of dayImages) {
    assert.equal(listed.filter((i) => i === img).length, 1, `${img} should be listed once`);
  }
  for (const img of listed) assert.ok(dayImages.includes(img), `listed but not a day image on disk: ${img}`);
});

test("catalog has no emoji", () => {
  assert.ok(!EMOJI.test(catalogText));
});

test("catalog has no mojibake sequences", () => {
  assert.ok(!/\u00c3|\u00e2\u20ac/.test(catalogText));
});
