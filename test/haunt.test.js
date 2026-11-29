import { test } from "node:test";
import assert from "node:assert/strict";
import { TREATMENTS, treatmentFor, beamLight, parseBeamCoord, LIT_INNER, LIT_OUTER } from "../assets/js/haunt.js";

test("treatmentFor cycles so neighbouring frames differ", () => {
  for (let i = 0; i < 12; i++) {
    assert.ok(TREATMENTS.includes(treatmentFor(i)));
    assert.notEqual(treatmentFor(i), treatmentFor(i + 1));
  }
  assert.equal(treatmentFor(-1), TREATMENTS[0]);
  assert.equal(treatmentFor(1.5), TREATMENTS[0]);
});

test("beamLight is 1 on or near the painting and 0 far away", () => {
  const rect = { left: 100, top: 100, width: 200, height: 150 };
  assert.equal(beamLight(rect, 200, 175), 1);
  assert.equal(beamLight(rect, 100 - LIT_INNER, 175), 1);
  assert.equal(beamLight(rect, 100 - LIT_OUTER - 1, 175), 0);
  const mid = beamLight(rect, 100 - (LIT_INNER + LIT_OUTER) / 2, 175);
  assert.ok(mid > 0.49 && mid < 0.51);
});

test("beamLight is 0 for missing or non-finite input", () => {
  assert.equal(beamLight(null, 0, 0), 0);
  assert.equal(beamLight({ left: 0, top: 0, width: 10, height: 10 }, NaN, 0), 0);
});

test("parseBeamCoord reads px, percentages, and falls back to the centre", () => {
  assert.equal(parseBeamCoord("123px", 800), 123);
  assert.equal(parseBeamCoord("50%", 800), 400);
  assert.equal(parseBeamCoord("", 800), 400);
  assert.equal(parseBeamCoord(undefined, 600), 300);
});
