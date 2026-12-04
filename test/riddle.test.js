// Feature: per-game-door-code, Property 10: Riddle answers ignore case and surrounding whitespace
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { evaluate, normalize } from "../assets/js/puzzles/riddle.js";

const word = fc.stringMatching(/^[a-z]{1,12}$/);
const pad = fc.stringMatching(/^[ \t\n]{0,4}$/);

test("Property 10: riddle answers ignore case and surrounding whitespace", () => {
  fc.assert(
    fc.property(word, fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }), pad, pad, (w, flips, lead, trail) => {
      const cased = [...w].map((c, i) => (flips[i] ? c.toUpperCase() : c)).join("");
      assert.equal(evaluate({ answers: [w] }, `${lead}${cased}${trail}`), "correct");
    }),
    { numRuns: 200 }
  );
});

test("an answer that normalizes to empty is never correct", () => {
  assert.equal(evaluate({ answers: ["x"] }, "   "), "incorrect");
  assert.equal(evaluate({ answers: ["x"] }, undefined), "incorrect");
});

test("Unicode limit: sharp s is not folded to ss", () => {
  assert.equal(normalize("\u00DF"), "\u00DF");
  assert.equal(evaluate({ answers: ["ss"] }, "\u00DF"), "incorrect");
});
