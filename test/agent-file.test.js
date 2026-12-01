import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  checkAgentFile,
  AGENT_FILE,
} from "../.github/scripts/verify-agent.mjs";

const agent = (paths) =>
  JSON.stringify({ toolsSettings: { fs_write: { allowedPaths: paths } } });

test("the real generation agent file passes", () => {
  const result = checkAgentFile(readFileSync(AGENT_FILE, "utf8"));
  assert.deepEqual(result, { ok: true, failed: null });
});

test("extra allowed paths fail", () => {
  const result = checkAgentFile(
    agent(["content/generated/**", "assets/images/art/**"]),
  );
  assert.equal(result.ok, false);
  assert.equal(result.failed, "allowedPaths");
});

test("a missing allowedPaths key fails", () => {
  const result = checkAgentFile(JSON.stringify({ toolsSettings: {} }));
  assert.equal(result.ok, false);
  assert.equal(result.failed, "allowedPaths");
});

test("invalid JSON fails without echoing contents", () => {
  const secret = "SECRET-CONTENT {";
  const result = checkAgentFile(secret);
  assert.equal(result.ok, false);
  assert.equal(result.failed, "parse");
  assert.ok(!JSON.stringify(result).includes("SECRET"));
});

test("museum-curator.json is unchanged", (t) => {
  const r = spawnSync(
    "git",
    ["diff", "--exit-code", "--", ".kiro/agents/museum-curator.json"],
    { encoding: "utf8" },
  );
  if (r.error || r.status === 128) {
    t.skip("git is unavailable");
    return;
  }
  assert.equal(r.status, 0, "museum-curator.json has uncommitted changes");
});
