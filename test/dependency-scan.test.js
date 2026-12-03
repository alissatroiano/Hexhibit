// Dependency scan. Validates: Requirements 14.2, 14.4, 14.7, 15.7
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", ".git"]);

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const rel = (f) => relative(ROOT, f).split(sep).join("/");
const isCode = (f) => /\.(js|mjs|cjs|html)$/.test(f);

// Collect module specifiers from import/export-from, dynamic import, and require.
function specifiers(source) {
  const found = [];
  const patterns = [
    /\bimport\s+(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']/g,
    /\bexport\s+[^'";]*?\sfrom\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) found.push(m[1]);
  }
  return found;
}

const isFastCheck = (s) => s === "fast-check" || s.startsWith("fast-check/");

function filesWith(files, pred) {
  return files.filter((f) => specifiers(readFileSync(f, "utf8")).some(pred)).map(rel);
}

const appFiles = [
  ...walk(join(ROOT, "assets")).filter(isCode),
  ...walk(join(ROOT, "netlify")).filter(isCode),
  join(ROOT, "teacher.html"),
].filter(existsSync);

test("no app file under assets/, netlify/ or teacher.html imports fast-check", () => {
  assert.deepEqual(filesWith(appFiles, isFastCheck), []);
});

test("fast-check is imported only from files under test/", () => {
  const all = walk(ROOT).filter(isCode);
  const importers = filesWith(all, isFastCheck);
  const outside = importers.filter((f) => !f.startsWith("test/"));
  assert.deepEqual(outside, []);
});

test("package.json has no dependencies and only fast-check as devDependency", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(Object.keys(pkg.devDependencies ?? {}), ["fast-check"]);
});

test("netlify files import only node: built-ins or relative modules", () => {
  const bad = [];
  for (const f of walk(join(ROOT, "netlify")).filter(isCode)) {
    for (const s of specifiers(readFileSync(f, "utf8"))) {
      if (!s.startsWith("node:") && !s.startsWith("./") && !s.startsWith("../")) {
        bad.push(`${rel(f)}: ${s}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
