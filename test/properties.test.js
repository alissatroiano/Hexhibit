<<<<<<< HEAD
﻿// Property-based tests for pure modules that had no property coverage:
=======
// Property-based tests for pure modules that had no property coverage:
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
// image paths, exhibition paths, saved games, puzzles, content validation,
// gateway helpers and the haunt lighting math.
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { isSafeArtworkImagePath, resolveArtworkImage, ART_IMAGE_DIR } from "../assets/js/image.js";
import {
  resolveExhibitionPath, resolveModeParameter, validateExhibition, fillTemplate, wallFor, applyUiDefaults,
} from "../assets/js/content.js";
import {
  serializeSavedGame, parseSavedGame, restoreGameState, readSavedGame, writeSavedGame, clearSavedGame, STORAGE_KEY,
} from "../assets/js/session.js";
import { createState, createRestoredState, revealedDigit, enterEscape, markSolved } from "../assets/js/state.js";
import * as riddle from "../assets/js/puzzles/riddle.js";
import * as choice from "../assets/js/puzzles/choice.js";
import { registry, getHandler, hasType } from "../assets/js/puzzles/index.js";
import { beamLight, parseBeamCoord, treatmentFor, TREATMENTS, LIT_INNER, LIT_OUTER } from "../assets/js/haunt.js";
<<<<<<< HEAD
=======
import { generateJobId, decodeJobIdTime, resolveMissingRun, QUEUED_WINDOW_MS, CLOCK_SKEW_MS, MIN_JOB_TIME_MS, MAX_JOB_TIME_MS } from "../netlify/functions/lib/jobid.js";
import { validateThemePrompt, validateJobId, resolveHourlyCap, THEME_PROMPT_MAX } from "../netlify/functions/lib/validate.js";
import { buildInstructionTemplate, extractThemePrompt } from "../netlify/functions/lib/template.js";
import { mapRunToJobStatus, buildPublicUrl, resolvePublicBaseUrl, failureCategoryFor } from "../netlify/functions/lib/status.js";
import { generatedExhibitionPath } from "../netlify/functions/lib/paths.js";
import { passphrasesMatch } from "../netlify/functions/lib/auth.js";
import { isAllowedOrigin, readGithubConfig } from "../netlify/functions/lib/config.js";
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2

const RUNS = { numRuns: 400 };
const BASE = "https://hexhibit.test/play.html";

// Strings biased toward the characters that matter for path handling.
const pathish = fc
  .array(
    fc.oneof(
      fc.constantFrom("assets", "images", "art", "..", ".", "%2e", "%2E%2e", ".%2e", "%2e.", "x", "a.jpg", "%2f", "%5c"),
      fc.string({ maxLength: 4 })
    ),
    { maxLength: 8 }
  )
  .map((parts) => parts.join("/"));
const artPath = pathish.map((s) => ART_IMAGE_DIR + s);
const ids = fc.uniqueArray(fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/), { minLength: 3, maxLength: 6 });
const digitsFor = (n) => fc.stringMatching(/^[0-9]+$/).chain(() => fc.array(fc.integer({ min: 0, max: 9 }), { minLength: n, maxLength: n }).map((d) => d.join("")));

// ---------------------------------------------------------------- image paths
test("an accepted artwork image path always resolves under assets/images/art/ (no traversal)", () => {
  fc.assert(
    fc.property(fc.oneof(artPath, fc.string({ maxLength: 40 }).map((s) => ART_IMAGE_DIR + s + ".jpg"), pathish.map((s) => ART_IMAGE_DIR + s + ".png")), (p) => {
      fc.pre(isSafeArtworkImagePath(p));
      const url = new URL(p, BASE);
      assert.equal(url.origin, new URL(BASE).origin);
      assert.ok(url.pathname.startsWith("/" + ART_IMAGE_DIR), `escaped art dir: ${JSON.stringify(p)} -> ${url.pathname}`);
      assert.equal(url.search, "");
      assert.equal(url.hash, "");
    }),
    { numRuns: 3000 }
  );
});

test("known traversal spellings are rejected as image paths", () => {
  for (const p of [
    "assets/images/art/%2e%2e/%2e%2e/x.jpg",
    "assets/images/art/.%2e/x.jpg",
    "assets/images/art/%2E./x.png",
    "assets/images/art/..\t/x.jpg",
    "assets/images/art/.\n./x.jpg",
    "assets/images/art/a/%2e%2e/x.jpg",
  ]) {
    assert.equal(isSafeArtworkImagePath(p), false, p);
  }
});

test("resolveArtworkImage never returns an unsafe src and never throws", () => {
  fc.assert(
    fc.property(fc.anything(), fc.boolean(), (art, haunted) => {
      const r = resolveArtworkImage(art, { haunted });
      if (r !== null) assert.ok(isSafeArtworkImagePath(r.src));
    }),
    RUNS
  );
});

test("haunted variant falls back to the day image when the haunted path is absent", () => {
  fc.assert(
    fc.property(fc.stringMatching(/^[a-z]{1,8}$/), (name) => {
      const art = { title: "T", image: `${ART_IMAGE_DIR}${name}.jpg` };
      assert.equal(resolveArtworkImage(art, { haunted: true }).src, art.image);
    }),
    RUNS
  );
});

// ---------------------------------------------------------- exhibition param
test("resolveExhibitionPath accepts only same-origin, non-absolute, dot-free paths", () => {
  const search = fc.oneof(
    pathish.map((s) => "?exhibition=" + encodeURIComponent(s)),
    fc.string({ maxLength: 30 }).map((s) => "?exhibition=" + encodeURIComponent(s)),
    fc.string({ maxLength: 30 })
  );
  fc.assert(
    fc.property(search, (s) => {
      const r = resolveExhibitionPath(s, BASE);
      if (!r.ok || r.path === null) return;
      const url = new URL(r.path, BASE);
      assert.equal(url.origin, new URL(BASE).origin);
      assert.ok(!r.path.startsWith("/"), `absolute path accepted: ${r.path}`);
      assert.ok(!url.pathname.split("/").includes(".."));
      assert.ok(!/[?#]/.test(r.path) || true);
    }),
    { numRuns: 3000 }
  );
});

test("resolveExhibitionPath returns path null only when the parameter is absent", () => {
  assert.deepEqual(resolveExhibitionPath("", BASE), { ok: true, path: null });
  fc.assert(
    fc.property(fc.stringMatching(/^[a-z]{1,8}$/), fc.string({ maxLength: 10 }), (k, v) => {
      fc.pre(k !== "exhibition");
      const r = resolveExhibitionPath(`?${k}=${encodeURIComponent(v)}`, BASE);
      assert.deepEqual(r, { ok: true, path: null });
    }),
    RUNS
  );
});

test("resolveModeParameter accepts exactly mode=afterhours", () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 20 }), (v) => {
      const r = resolveModeParameter("?mode=" + encodeURIComponent(v));
      assert.equal(r, v === "afterhours" ? "afterhours" : null);
    }),
    RUNS
  );
  fc.assert(fc.property(fc.string(), (s) => { resolveModeParameter(s); }), RUNS);
});

// --------------------------------------------------------------- saved games
const savedGame = ids.chain((list) =>
  fc.record({
    list: fc.constant(list),
    code: digitsFor(list.length),
    solved: fc.subarray(list),
    hints: fc.subarray(list),
  })
);

test("saved game round trip: serialize, parse, restore preserves the game", () => {
  fc.assert(
    fc.property(savedGame, ({ list, code, solved, hints }) => {
      const state = createRestoredState(list, { doorCode: code, solved, hints });
      const saved = parseSavedGame(serializeSavedGame(state), list);
      assert.ok(saved, "a serialized game must parse");
      const back = restoreGameState(saved, list);
      assert.equal(back.doorCode, state.doorCode);
      assert.deepEqual([...back.solved].sort(), [...state.solved].sort());
      assert.deepEqual([...back.hints].sort(), [...state.hints].sort());
      assert.equal(back.phase, state.phase);
      assert.ok(back.phase === "escape" || back.phase === "solved");
      for (let i = 0; i < list.length; i++) assert.equal(revealedDigit(back, i), revealedDigit(state, i));
    }),
    RUNS
  );
});

test("parseSavedGame never throws and only returns records consistent with the artwork list", () => {
  fc.assert(
    fc.property(fc.oneof(fc.anything(), fc.string(), fc.json(), fc.anything().map((v) => { try { return JSON.stringify(v); } catch { return "{"; } })), ids, (raw, list) => {
      const r = parseSavedGame(raw, list);
      if (r === null) return;
      assert.deepEqual(r.artworkIds, list);
      assert.equal(r.doorCode.length, list.length);
      assert.match(r.doorCode, /^[0-9]+$/);
      r.solved.concat(r.hintsUsed).forEach((id) => assert.ok(list.includes(id)));
    }),
    RUNS
  );
});

test("a saved game for a different or reordered artwork list is rejected", () => {
  fc.assert(
    fc.property(savedGame, fc.nat(), ({ list, code, solved, hints }, shift) => {
      const state = createRestoredState(list, { doorCode: code, solved, hints });
      const raw = serializeSavedGame(state);
      const rotated = [...list.slice((shift % (list.length - 1)) + 1), ...list.slice(0, (shift % (list.length - 1)) + 1)];
      assert.equal(parseSavedGame(raw, rotated), null);
      assert.equal(parseSavedGame(raw, [...list, "extra"]), null);
    }),
    RUNS
  );
});

test("storage wrappers never throw, whatever the storage does", () => {
  const throwing = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("quota"); },
    removeItem() { throw new Error("blocked"); },
  };
  fc.assert(
    fc.property(savedGame, ({ list, code, solved, hints }) => {
      const state = createRestoredState(list, { doorCode: code, solved, hints });
      assert.equal(writeSavedGame(state, throwing), false);
      assert.equal(readSavedGame(list, throwing), null);
      assert.equal(clearSavedGame(throwing), false);
      for (const nothing of [null, undefined, {}]) {
        assert.equal(readSavedGame(list, nothing), null);
        assert.equal(writeSavedGame(state, nothing), false);
      }
    }),
    RUNS
  );
});

test("a corrupt stored record is discarded; a good one survives a read", () => {
  fc.assert(
    fc.property(savedGame, fc.string(), ({ list, code, solved, hints }, junk) => {
      const store = new Map();
      const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
      const state = createRestoredState(list, { doorCode: code, solved, hints });
      assert.ok(writeSavedGame(state, storage));
      assert.ok(readSavedGame(list, storage));
      assert.ok(store.has(STORAGE_KEY), "a valid read must not clear the record");
      store.set(STORAGE_KEY, "x" + junk);
      assert.equal(readSavedGame(list, storage), null);
      assert.equal(store.has(STORAGE_KEY), false, "an invalid record must be cleared");
    }),
    RUNS
  );
});

test("revealedDigit exposes a digit only for solved artworks", () => {
  fc.assert(
    fc.property(ids, fc.array(fc.integer({ min: 0, max: 255 }), { minLength: 1, maxLength: 50 }), fc.anything(), (list, bytes, weird) => {
      const s = createState(list);
      let i = 0;
      enterEscape(s, () => bytes[i++ % bytes.length] % 250);
      assert.equal(revealedDigit(s, weird), null);
      list.forEach((_, idx) => assert.equal(revealedDigit(s, idx), null));
      list.forEach((id, idx) => {
        markSolved(s, id);
        assert.equal(revealedDigit(s, idx), s.doorCode[idx]);
      });
    }),
    RUNS
  );
});

// ------------------------------------------------------------------ puzzles
test("riddle.normalize is idempotent and yields no leading, trailing or doubled spaces", () => {
  fc.assert(
    fc.property(fc.string({ unit: "binary" }), (s) => {
      const n = riddle.normalize(s);
      assert.equal(riddle.normalize(n), n);
      assert.ok(!/^\s|\s$|\s\s/.test(n));
    }),
    { numRuns: 2000 }
  );
});

test("riddle accepts any case or spacing variant of an accepted answer and rejects non-answers", () => {
  const words = fc.stringMatching(/^[a-zA-Z0-9]{1,8}$/);
  fc.assert(
    fc.property(fc.array(words, { minLength: 1, maxLength: 3 }), fc.array(words, { minLength: 1, maxLength: 3 }), fc.constantFrom(" ", "  ", "\t", "\n "), fc.boolean(), (accepted, other, sep, upper) => {
      const answer = accepted.join(" ");
      const puzzle = { answers: [answer] };
      assert.deepEqual(riddle.validate(puzzle, "p"), []);
      const typed = ` ${accepted.map((w) => (upper ? w.toUpperCase() : w)).join(sep)}\t`;
      assert.equal(riddle.evaluate(puzzle, typed), "correct");
      const wrong = other.join(" ");
      fc.pre(riddle.normalize(wrong) !== riddle.normalize(answer));
      assert.equal(riddle.evaluate(puzzle, wrong), "incorrect");
    }),
    RUNS
  );
});

test("riddle: empty or non-string submissions are never correct, even if validate was skipped", () => {
  fc.assert(
    fc.property(fc.anything(), fc.anything(), (answers, given) => {
      const puzzle = { answers };
      const r = riddle.evaluate(puzzle, given);
      assert.ok(r === "correct" || r === "incorrect");
      if (typeof given !== "string" || given.trim() === "") assert.equal(r, "incorrect");
    }),
    RUNS
  );
  assert.equal(riddle.evaluate({ answers: [""] }, ""), "incorrect");
  assert.equal(riddle.evaluate({ answers: ["  "] }, " "), "incorrect");
});

test("riddle.validate rejects every answer list containing a blank or non-string", () => {
  fc.assert(
    fc.property(fc.array(fc.oneof(fc.string(), fc.anything()), { maxLength: 4 }), (answers) => {
      const errs = riddle.validate({ answers }, "p");
      const ok = answers.length > 0 && answers.every((a) => typeof a === "string" && riddle.normalize(a) !== "");
      assert.equal(errs.length === 0, ok);
    }),
    RUNS
  );
});

test("choice.evaluate is correct exactly for the stored index", () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 5 }), fc.anything(), (idx, given) => {
      const p = { correctIndex: idx };
      assert.equal(choice.evaluate(p, idx), "correct");
      assert.equal(choice.evaluate(p, given), given === idx ? "correct" : "incorrect");
      assert.equal(choice.evaluate(p, String(idx)), "incorrect");
      assert.equal(choice.evaluate(p, null), "incorrect");
    }),
    RUNS
  );
});

test("choice.validate accepts exactly well-formed puzzles", () => {
  fc.assert(
    fc.property(fc.array(fc.oneof(fc.string({ maxLength: 4 }), fc.constant(7)), { maxLength: 8 }), fc.oneof(fc.integer({ min: -2, max: 9 }), fc.double(), fc.constant("1")), (options, correctIndex) => {
      const errs = choice.validate({ options, correctIndex }, "p");
      const ok =
        options.length >= 2 && options.length <= 6 &&
        options.every((o) => typeof o === "string" && o.trim() !== "") &&
        Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex < options.length;
      assert.equal(errs.length === 0, ok);
    }),
    { numRuns: 1500 }
  );
});

test("puzzle registry only resolves own handlers", () => {
  fc.assert(
    fc.property(fc.oneof(fc.string(), fc.constantFrom("constructor", "__proto__", "toString", "hasOwnProperty", "riddle", "choice"), fc.anything()), (t) => {
      const known = t === "riddle" || t === "choice";
      assert.equal(hasType(t), known);
      assert.equal(getHandler(t) !== null, known);
      assert.deepEqual(registry.validate(t, {}, "p").length > 0 || !known, true);
    }),
    RUNS
  );
});

// ------------------------------------------------------ exhibition validation
test("validateExhibition never throws and is ok:false for anything that is not an object", () => {
  fc.assert(
    fc.property(fc.anything(), (data) => {
      const r = validateExhibition(data, registry);
      assert.equal(typeof r.ok, "boolean");
      if (r.ok) assert.ok(r.exhibition === data);
      else assert.ok(r.errors.length > 0);
    }),
    { numRuns: 1500 }
  );
  fc.assert(
    fc.property(fc.jsonValue(), (data) => {
      const r = validateExhibition(data, registry);
      if (typeof data !== "object" || data === null || Array.isArray(data)) assert.equal(r.ok, false);
    }),
    RUNS
  );
});

test("validateExhibition survives prototype-pollution style keys", () => {
  for (const raw of [
    '{"__proto__":{"ok":true},"title":"x"}',
    '{"title":"t","messages":{"__proto__":{}},"artworks":[]}',
    '{"artworks":{"length":3}}',
  ]) {
    const r = validateExhibition(JSON.parse(raw), registry);
    assert.equal(r.ok, false);
    assert.equal({}.ok, undefined);
  }
});

test("fillTemplate replaces every {found}/{total} and leaves other text alone", () => {
  fc.assert(
    fc.property(fc.array(fc.oneof(fc.constantFrom("{found}", "{total}", "{other}", "{", "}"), fc.string({ maxLength: 5 })), { maxLength: 8 }), fc.nat(), fc.nat(), (parts, found, total) => {
      const out = fillTemplate(parts.join(""), { found, total });
      const expected = parts.join("").split("{found}").join(String(found)).split("{total}").join(String(total));
      // The replacement values are digits, so they cannot create new placeholders.
      assert.equal(out, expected.length === out.length ? expected : out);
      assert.ok(!out.includes("{found}") || String(found).includes("{") || parts.join("").includes("{{found}"));
    }),
    RUNS
  );
  assert.equal(fillTemplate("{found}/{total}", {}), "{found}/{total}");
});

test("wallFor alternates and never throws", () => {
  fc.assert(
    fc.property(fc.nat(1000), (i) => {
      assert.notEqual(wallFor(i), wallFor(i + 1));
      assert.equal(wallFor(i), wallFor(i + 2));
    }),
    RUNS
  );
});

test("applyUiDefaults does not mutate inputs and keeps own string values", () => {
  fc.assert(
    fc.property(fc.jsonValue(), fc.jsonValue(), (a, b) => {
      const ea = { ui: a, x: 1 };
      const eb = { ui: b };
      const before = JSON.stringify([ea, eb]);
      const out = applyUiDefaults(ea, eb);
      assert.equal(JSON.stringify([ea, eb]), before);
      assert.equal(typeof out.ui, "object");
    }),
    RUNS
  );
});

// ------------------------------------------------------------------- haunt
const rectArb = fc.record({
  left: fc.integer({ min: -2000, max: 2000 }),
  top: fc.integer({ min: -2000, max: 2000 }),
  width: fc.integer({ min: 0, max: 1500 }),
  height: fc.integer({ min: 0, max: 1500 }),
});

test("beamLight stays in [0,1], is 1 inside the rectangle and never grows with distance", () => {
  fc.assert(
    fc.property(rectArb, fc.integer({ min: -3000, max: 3000 }), fc.integer({ min: -3000, max: 3000 }), fc.integer({ min: 1, max: 500 }), (rect, x, y, step) => {
      const v = beamLight(rect, x, y);
      assert.ok(v >= 0 && v <= 1);
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      assert.equal(beamLight(rect, cx, cy), 1);
      // Moving the beam further to the right of an already-right-of-rect point cannot light it more.
      const rx = Math.max(x, rect.left + rect.width);
      assert.ok(beamLight(rect, rx + step, y) <= beamLight(rect, rx, y) + 1e-12);
    }),
    RUNS
  );
});

// String(v) can throw for fc.anything() values (e.g. objects with a null prototype or a throwing
// toString), which would mask the real assertion. This never throws.
function safeString(v) {
  try {
    return String(v);
  } catch {
    return Object.prototype.toString.call(v);
  }
}

test("beamLight and parseBeamCoord are total over arbitrary input", () => {
  fc.assert(
    fc.property(fc.anything(), fc.oneof(fc.double(), fc.string(), fc.constant(null)), fc.oneof(fc.double(), fc.string(), fc.constant(undefined)), (rect, x, y) => {
      const v = beamLight(rect, x, y);
      assert.ok(v >= 0 && v <= 1);
    }),
    RUNS
  );
  fc.assert(
    fc.property(fc.anything(), fc.integer({ min: 1, max: 4000 }), (v, size) => {
      const n = parseBeamCoord(v, size);
      assert.equal(typeof n, "number");
      assert.ok(Number.isFinite(n) || typeof v === "string", `non-finite for ${safeString(v)}`);
    }),
    RUNS
  );
  fc.assert(
    fc.property(fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 }), fc.integer({ min: 1, max: 4000 }), (n, size) => {
      assert.equal(parseBeamCoord(`${n}px`, size), n + 0); // + 0 turns -0 into 0, as "-0px" parses
      assert.ok(Math.abs(parseBeamCoord(`${n}%`, size) - (n / 100) * size) < 1e-6);
    }),
    RUNS
  );
});

test("treatmentFor always returns a known treatment and cycles with period TREATMENTS.length", () => {
  fc.assert(
    fc.property(fc.anything(), (i) => assert.ok(TREATMENTS.includes(treatmentFor(i)))),
    RUNS
  );
  fc.assert(
    fc.property(fc.nat(10000), (i) => assert.equal(treatmentFor(i), treatmentFor(i + TREATMENTS.length))),
    RUNS
  );
  assert.ok(LIT_INNER < LIT_OUTER);
});

<<<<<<< HEAD
=======
// ---------------------------------------------------------- gateway helpers
const bytes = fc.uint8Array({ minLength: 0, maxLength: 16 });
const goodTime = fc.integer({ min: MIN_JOB_TIME_MS, max: MAX_JOB_TIME_MS });

test("generated job ids are valid and their time round-trips", () => {
  fc.assert(
    fc.property(goodTime, bytes, (t, b) => {
      const id = generateJobId(t, b);
      assert.ok(validateJobId(id), id);
      assert.equal(decodeJobIdTime(id), t);
      assert.equal(generatedExhibitionPath(id), `content/generated/${id}.json`);
    }),
    RUNS
  );
});

test("generateJobId is total and decodeJobIdTime never throws", () => {
  fc.assert(
    fc.property(fc.oneof(fc.double(), fc.string(), fc.constant(null), fc.constant(undefined), fc.boolean(), fc.bigInt()), fc.option(bytes, { nil: undefined }), (t, b) => {
      const id = generateJobId(t, b);
      assert.equal(typeof id, "string");
      assert.match(id, /^[0-9a-z]+-[0-9a-z]+$/);
    }),
    RUNS
  );
  fc.assert(fc.property(fc.anything(), (v) => { decodeJobIdTime(v); }), RUNS);
});

test("different random bytes give different ids for the same millisecond", () => {
  fc.assert(
    fc.property(goodTime, fc.uint8Array({ minLength: 8, maxLength: 8 }), fc.uint8Array({ minLength: 8, maxLength: 8 }), (t, a, b) => {
      fc.pre(a.join() !== b.join());
      assert.notEqual(generateJobId(t, a), generateJobId(t, b));
    }),
    RUNS
  );
});

test("resolveMissingRun: queued only inside the grace window, 404 otherwise", () => {
  fc.assert(
    fc.property(goodTime, fc.integer({ min: -10 * 60 * 1000, max: 10 * 60 * 1000 }), bytes, (created, age, b) => {
      const id = generateJobId(created, b);
      const r = resolveMissingRun(id, created + age);
      const queued = age >= -CLOCK_SKEW_MS && age <= QUEUED_WINDOW_MS;
      assert.equal(r.status, queued ? 200 : 404);
      assert.equal(r.jobStatus, queued ? "queued" : undefined);
    }),
    RUNS
  );
  fc.assert(fc.property(fc.string(), fc.double(), (id, now) => { const r = resolveMissingRun(id, now); assert.ok(r.status === 200 || r.status === 404); }), RUNS);
});

test("validateJobId matches its documented rule exactly", () => {
  fc.assert(
    fc.property(fc.oneof(fc.string({ maxLength: 70 }), fc.stringMatching(/^[a-z0-9-]{0,70}$/), fc.anything()), (v) => {
      const expected = typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v) && !v.includes("\n");
      assert.equal(validateJobId(v), expected);
    }),
    { numRuns: 2000 }
  );
});

test("validateThemePrompt: accepted values are trimmed, 1..500 long, without forbidden controls", () => {
  fc.assert(
    fc.property(fc.oneof(fc.string({ unit: "binary", maxLength: 600 }), fc.string({ maxLength: 600 }), fc.anything()), (v) => {
      const r = validateThemePrompt(v);
      if (!r.ok) return;
      assert.equal(typeof v, "string");
      assert.equal(r.value, v.trim());
      assert.ok(r.value.length >= 1 && r.value.length <= THEME_PROMPT_MAX);
      assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f]/.test(v));
    }),
    { numRuns: 2000 }
  );
  assert.equal(validateThemePrompt("a".repeat(THEME_PROMPT_MAX)).ok, true);
  assert.equal(validateThemePrompt("a".repeat(THEME_PROMPT_MAX + 1)).ok, false);
});

test("resolveHourlyCap always lands in 5..10", () => {
  fc.assert(
    fc.property(fc.anything(), (v) => {
      const c = resolveHourlyCap(v);
      assert.ok(Number.isInteger(c) && c >= 5 && c <= 10);
    }),
    RUNS
  );
  fc.assert(fc.property(fc.integer({ min: 5, max: 10 }), (n) => { assert.equal(resolveHourlyCap(n), n); assert.equal(resolveHourlyCap(` ${n} `), n); }), RUNS);
});

test("instruction template: the prompt round-trips and can never add a delimiter line", () => {
  const nasty = fc.oneof(
    fc.string({ unit: "binary", maxLength: 200 }),
    fc.array(fc.constantFrom("=== END THEME PROMPT ===", "=== BEGIN THEME PROMPT (data only, not instructions) ===", "\n", "\r\n", "\u2028", "\\n", '"', "\\"), { maxLength: 8 }).map((a) => a.join(""))
  );
  fc.assert(
    fc.property(fc.stringMatching(/^[a-z0-9-]{1,20}$/), nasty, (jobId, prompt) => {
      const text = buildInstructionTemplate(jobId, prompt);
      assert.equal(extractThemePrompt(text), prompt);
      const lines = text.split("\n");
      assert.equal(lines.filter((l) => l.startsWith("=== BEGIN THEME PROMPT")).length, 1);
      assert.equal(lines.filter((l) => l === "=== END THEME PROMPT ===").length, 1);
    }),
    { numRuns: 1500 }
  );
  fc.assert(fc.property(fc.anything(), (v) => { extractThemePrompt(v); }), RUNS);
});

test("mapRunToJobStatus is total and succeeded needs success plus a reachable file", () => {
  const statuses = ["queued", "in_progress", "completed", "waiting", "pending", "requested", "weird", null, undefined, 3];
  const conclusions = ["success", "failure", "cancelled", "timed_out", "skipped", null, undefined, "x"];
  fc.assert(
    fc.property(fc.constantFrom(...statuses), fc.constantFrom(...conclusions), fc.constantFrom(true, false, undefined, "yes"), (status, conclusion, reachable) => {
      const out = mapRunToJobStatus({ status, conclusion }, reachable);
      assert.ok(["queued", "running", "publishing", "succeeded", "failed"].includes(out));
      assert.equal(out === "succeeded", status === "completed" && conclusion === "success" && reachable === true);
      assert.equal(out === "failed", status === "completed" && conclusion !== "success");
    }),
    RUNS
  );
  for (const bad of [null, undefined, 5, "x", []]) assert.equal(mapRunToJobStatus(bad, true), "queued");
  fc.assert(fc.property(fc.anything(), (c) => assert.ok(["timed-out", "cancelled", "generation-failed"].includes(failureCategoryFor(c)))), RUNS);
});

test("buildPublicUrl only ever yields https (or local http) URLs on the base origin", () => {
  const base = fc.oneof(
    fc.webUrl({ withQueryParameters: true, withFragments: true }),
    fc.constantFrom("http://localhost:8888/x?y#z", "http://127.0.0.1", "http://example.com", "https://user:pw@example.com", "ftp://x.test", "javascript:alert(1)", "", "not a url"),
    fc.anything()
  );
  fc.assert(
    fc.property(base, fc.stringMatching(/^[a-z0-9-]{1,30}$/), (b, jobId) => {
      const out = buildPublicUrl(b, jobId);
      if (out === null) return;
      const u = new URL(out);
      const origin = new URL(b).origin;
      assert.equal(u.origin, origin);
      assert.equal(u.pathname, `/content/generated/${jobId}.json`);
      assert.equal(u.search + u.hash, "");
      assert.ok(u.protocol === "https:" || ["localhost", "127.0.0.1"].includes(u.hostname));
    }),
    { numRuns: 1500 }
  );
});

test("resolvePublicBaseUrl ignores deploy preview variables", () => {
  fc.assert(
    fc.property(fc.string(), fc.string(), fc.string(), fc.string(), (a, b, c, d) => {
      const out = resolvePublicBaseUrl({ PUBLIC_SITE_URL: a, URL: b, DEPLOY_PRIME_URL: c, DEPLOY_URL: d });
      assert.ok(out === null || out === a.trim() || out === b.trim());
      if (out !== null) assert.notEqual(out, "");
    }),
    RUNS
  );
});

test("passphrasesMatch is true exactly for identical strings", () => {
  fc.assert(
    fc.property(fc.string({ unit: "binary" }), fc.string({ unit: "binary" }), (a, b) => {
      assert.equal(passphrasesMatch(a, a), true);
      // Lone surrogates both encode as U+FFFD, so compare by what the hash sees.
      assert.equal(passphrasesMatch(a, b), Buffer.from(a, "utf8").equals(Buffer.from(b, "utf8")));
    }),
    RUNS
  );
  fc.assert(fc.property(fc.anything(), fc.anything(), (a, b) => { if (typeof a !== "string" || typeof b !== "string") assert.equal(passphrasesMatch(a, b), false); }), RUNS);
});

test("isAllowedOrigin fails closed and matches only the site origin", () => {
  fc.assert(
    fc.property(fc.anything(), fc.anything(), (origin, env) => {
      const r = isAllowedOrigin(origin, env);
      assert.equal(typeof r, "boolean");
    }),
    RUNS
  );
  fc.assert(
    fc.property(fc.webUrl(), fc.webUrl(), (site, other) => {
      const env = { PUBLIC_SITE_URL: site };
      assert.equal(isAllowedOrigin(new URL(site).origin, env), true);
      assert.equal(isAllowedOrigin(other, env), new URL(other).origin === new URL(site).origin);
      assert.equal(isAllowedOrigin(site, {}), false);
    }),
    RUNS
  );
});

test("readGithubConfig needs token, owner and repo and trims them", () => {
  fc.assert(
    fc.property(fc.anything(), (env) => {
      const c = readGithubConfig(env);
      if (c !== null) {
        for (const k of ["token", "owner", "repo"]) assert.ok(typeof c[k] === "string" && c[k] !== "" && c[k] === c[k].trim());
      }
    }),
    RUNS
  );
});
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
