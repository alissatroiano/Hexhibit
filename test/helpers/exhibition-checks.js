// Reusable exhibition checks. Each function takes parsed exhibition data and
// returns an array of problem strings (empty when the check passes), so callers
// can assert on the list or reuse it from property tests. Mirrors the checks in
// test/exhibition-files.test.js without importing from it.
import { existsSync } from "node:fs";
import { validateExhibition } from "../../assets/js/content.js";
import { registry, getHandler } from "../../assets/js/puzzles/index.js";

const ROOT = new URL("../../", import.meta.url);
const IMAGE_PATH = /^assets\/images\/art\/[^?#\\:]*\.(jpg|jpeg|png|webp)$/;
const EMOJI = /\p{Extended_Pictographic}/u;
const IMAGE_KEYS = ["image", "hauntedImage"];

const isText = (v) => typeof v === "string" && v.trim() !== "";

function collectStrings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (v && typeof v === "object") Object.values(v).forEach((c) => collectStrings(c, out));
  return out;
}

// Runtime schema validation with the real puzzle registry.
export function checkSchema(data) {
  const result = validateExhibition(structuredClone(data), registry);
  return result.ok ? [] : result.errors.map((e) => (typeof e === "string" ? e : JSON.stringify(e)));
}

// Image paths are local, exist on disk, and an image carries a credit.
export function checkImages(data) {
  const problems = [];
  for (const a of data.artworks ?? []) {
    for (const key of IMAGE_KEYS) {
      if (a[key] === undefined) continue;
      if (typeof a[key] !== "string" || !IMAGE_PATH.test(a[key]) || a[key].split("/").includes("..")) {
        problems.push(`${a.id}.${key} must be a local path under assets/images/art/`);
      } else if (!existsSync(new URL(a[key], ROOT))) {
        problems.push(`${a.id}.${key} file is missing: ${a[key]}`);
      }
    }
    if (a.image !== undefined && !isText(a.credit)) problems.push(`${a.id} has an image but no credit`);
    if (a.hauntedImage !== undefined && !a.image) problems.push(`${a.id} has hauntedImage without image`);
  }
  return problems;
}

// The answer a player could type or pick, taken from the puzzle's own data.
function acceptedAnswer(puzzle) {
  if (puzzle.type === "riddle") return Array.isArray(puzzle.answers) ? puzzle.answers[0] : undefined;
  if (puzzle.type === "choice") return puzzle.correctIndex;
  return undefined;
}

// Every puzzle must be solved by its own accepted answer through its handler.
export function checkSolvable(data) {
  const problems = [];
  const ids = (data.artworks ?? []).map((a) => a.id);
  if (new Set(ids).size !== ids.length) problems.push("duplicate artwork ids");
  for (const a of data.artworks ?? []) {
    const p = a.puzzle;
    const handler = p && getHandler(p.type);
    if (!handler) {
      problems.push(`${a.id}: unknown puzzle type ${p && p.type}`);
      continue;
    }
    if (handler.evaluate(p, acceptedAnswer(p)) !== "correct") {
      problems.push(`${a.id}: puzzle is not solvable from its own accepted answer`);
    }
  }
  return problems;
}

// No door digits or door code anywhere in the data.
export function checkNoDoorSecrets(data) {
  const problems = [];
  for (const a of data.artworks ?? []) {
    if (a.puzzle && "digit" in a.puzzle) problems.push(`${a.id}: remove puzzle.digit`);
  }
  if ("doorCode" in data) problems.push("exhibition must not contain a doorCode");
  return problems;
}

export function checkNoEmoji(data) {
  return collectStrings(data)
    .filter((s) => EMOJI.test(s))
    .map((s) => `emoji found in: ${s}`);
}

// Teaching fields: hint, nudge and explanation must be non-empty on every puzzle.
export function checkTeachingFields(data) {
  const problems = [];
  for (const a of data.artworks ?? []) {
    for (const key of ["hint", "nudge", "explanation"]) {
      if (!isText(a.puzzle && a.puzzle[key])) problems.push(`${a.id}: puzzle.${key} is missing or empty`);
    }
  }
  return problems;
}

export const ALL_CHECKS = {
  schema: checkSchema,
  images: checkImages,
  solvable: checkSolvable,
  noDoorSecrets: checkNoDoorSecrets,
  noEmoji: checkNoEmoji,
  teachingFields: checkTeachingFields,
};

// Runs every check and returns the combined problem list.
export function checkExhibition(data) {
  return Object.values(ALL_CHECKS).flatMap((fn) => fn(data));
}
