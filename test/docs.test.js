// Static check that `digit` is never required by docs or data. Scans only the README, schema and default exhibition.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("README has no \"digit\": JSON line and describes digit as optional, ignored or banned", () => {
  const lines = read("README.md").split("\n");
  assert.ok(!lines.some((l) => /"digit"\s*:/.test(l)));
  const legacy = lines.filter((l) => /`digit`/.test(l));
  for (const l of legacy) assert.match(l, /optional|ignored|no `digit`/i);
});

test("schema never lists digit as required", () => {
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node.required)) assert.ok(!node.required.includes("digit"));
    Object.values(node).forEach(walk);
  };
  walk(JSON.parse(read("content/exhibition.schema.json")));
});

test("default exhibition has no digit fields", () => {
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    assert.ok(!("digit" in node));
    Object.values(node).forEach(walk);
  };
  walk(JSON.parse(read("content/default-exhibition.json")));
});

