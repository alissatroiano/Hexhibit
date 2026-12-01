// Feature: teacher-room-generator, task 9.1: secret scan (Requirements 5.1, 5.2, 5.3, 5.5, 5.6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TEXT_EXT = /\.(js|mjs|cjs|json|html|css|yml|yaml|md|txt|svg)$/i;

// ---- Scanner patterns ----------------------------------------------------------------------------
export const CREDENTIAL_PATTERNS = [
  ["github token", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["github fine-grained token", /\bgithub_pat_[A-Za-z0-9_]{20,}\b/],
  ["api secret key", /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ["aws access key id", /\bAKIA[0-9A-Z]{16}\b/],
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["bearer literal", /\bBearer\s+[A-Za-z0-9._~+\/-]{24,}=*/],
  ["key assignment literal", /\b[A-Z0-9_]*(?:API_KEY|TOKEN|SECRET|PASSWORD)\b["']?\s*[:=]\s*["']?[A-Za-z0-9._\/+-]{16,}["']?/],
];
const PROCESS_ENV = /\bprocess\.env\b/;
const SECRET_ENV_NAME = /\b[A-Z0-9_]*(?:API_KEY|TOKEN|SECRET|PASSWORD)\b/;
const KIRO_KEY = /\bKIRO_API_KEY\b/;
// Allowed: `KIRO_API_KEY: ${{ secrets.NAME }}`.
const KIRO_SECRET_REF = /^\s*KIRO_API_KEY\s*:\s*\$\{\{\s*secrets\.[A-Za-z0-9_]+\s*\}\}\s*$/;

export function findCredentials(text) {
  const hits = [];
  for (const [name, re] of CREDENTIAL_PATTERNS) {
    const m = re.exec(text);
    // ${{ secrets.X }} references are not literals.
    if (m && !/\$\{\{/.test(m[0])) hits.push(name);
  }
  return hits;
}
export const hasProcessEnv = (text) => PROCESS_ENV.test(text);
export const hasSecretEnvName = (text) => SECRET_ENV_NAME.test(text) || PROCESS_ENV.test(text);

// Returns offending lines mentioning KIRO_API_KEY that are neither comments nor secrets references.
export function kiroKeyViolations(text) {
  return text.split(/\r?\n/).filter((line) => {
    if (!KIRO_KEY.test(line)) return false;
    if (/^\s*#/.test(line)) return false;
    return !KIRO_SECRET_REF.test(line);
  });
}

// ---- File walking --------------------------------------------------------------------------------
function walk(rel) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isFile()) return [rel];
  const out = [];
  for (const name of readdirSync(abs)) {
    if (name === "node_modules" || name === ".git") continue;
    out.push(...walk(join(rel, name)));
  }
  return out;
}
const textFiles = (rels) => rels.flatMap(walk).filter((f) => TEXT_EXT.test(f));
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const posix = (p) => p.split(sep).join("/");

const clientFiles = textFiles(["assets", "teacher.html"]);
const netlifyFiles = textFiles(["netlify"]);
const githubFiles = textFiles([".github"]);
const workflowFiles = githubFiles.filter((f) => /\.ya?ml$/i.test(f) && posix(f).includes("workflows/"));

// ---- Real tree -----------------------------------------------------------------------------------
test("scan covers the expected files", () => {
  assert.ok(clientFiles.length > 0);
  assert.ok(workflowFiles.length > 0, "workflow file found");
});

test("no credential-shaped strings in assets, teacher.html, netlify or .github", () => {
  for (const f of [...clientFiles, ...netlifyFiles, ...githubFiles]) {
    assert.deepEqual(findCredentials(read(f)), [], `credential-shaped string in ${posix(f)}`);
  }
});

test("client files never reference process.env", () => {
  for (const f of clientFiles) assert.equal(hasProcessEnv(read(f)), false, `process.env in ${posix(f)}`);
});

test("netlify files outside netlify/functions reference no secret env variables", () => {
  const outside = netlifyFiles.filter((f) => !posix(f).startsWith("netlify/functions/"));
  for (const f of outside) assert.equal(hasSecretEnvName(read(f)), false, `secret env reference in ${posix(f)}`);
});

test("KIRO_API_KEY appears only as a secrets reference in the workflow", () => {
  for (const f of workflowFiles) assert.deepEqual(kiroKeyViolations(read(f)), [], posix(f));
  // Outside the workflow it must not be set to a literal anywhere scanned.
  for (const f of [...clientFiles, ...netlifyFiles]) assert.equal(KIRO_KEY.test(read(f)), false, `KIRO_API_KEY in ${posix(f)}`);
});

// ---- Scanner self-checks (in memory) -------------------------------------------------------------
test("credential patterns flag secret-shaped samples", () => {
  const gh = "ghp_" + "a".repeat(36);
  assert.ok(findCredentials(`const t = "${gh}";`).includes("github token"));
  assert.ok(findCredentials("github_pat_" + "A1_".repeat(10)).includes("github fine-grained token"));
  assert.ok(findCredentials("key sk-" + "x".repeat(24)).includes("api secret key"));
  assert.ok(findCredentials("AKIA" + "A".repeat(16)).includes("aws access key id"));
  assert.ok(findCredentials("-----BEGIN RSA PRIVATE KEY-----").includes("private key block"));
  assert.ok(findCredentials("KIRO_API_KEY=abcdef0123456789abcd").includes("key assignment literal"));
});

test("credential patterns accept benign samples", () => {
  assert.deepEqual(findCredentials("KIRO_API_KEY: ${{ secrets.KIRO_API_KEY }}"), []);
  assert.deepEqual(findCredentials("const token = readToken(req);"), []);
  assert.deepEqual(findCredentials("Authorization: `Bearer ${token}`"), []);
  assert.deepEqual(findCredentials("hello world"), []);
});

test("process.env and secret-name detectors", () => {
  assert.ok(hasProcessEnv("const x = process.env.FOO;"));
  assert.ok(!hasProcessEnv("const environment = 1;"));
  assert.ok(hasSecretEnvName("GITHUB_TOKEN"));
  assert.ok(!hasSecretEnvName("const a = 1;"));
});

test("KIRO_API_KEY check allows secrets refs and comments, rejects literals", () => {
  assert.deepEqual(kiroKeyViolations("        KIRO_API_KEY: ${{ secrets.KIRO_API_KEY }}"), []);
  assert.deepEqual(kiroKeyViolations("# KIRO_API_KEY is the default name"), []);
  assert.equal(kiroKeyViolations("KIRO_API_KEY: abc123").length, 1);
  assert.equal(kiroKeyViolations("KIRO_API_KEY: ${{ vars.X }}").length, 1);
  assert.equal(kiroKeyViolations("run: echo $KIRO_API_KEY").length, 1);
});
