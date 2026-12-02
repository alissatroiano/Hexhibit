// Verifies the unattended generation agent file can only write to content/generated/**.
// Reports which check failed, never the file contents.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const AGENT_FILE = ".kiro/agents/museum-curator-generate.json";
export const ALLOWED_PATHS = ["content/generated/**"];

export function checkAgentFile(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, failed: "parse" };
  }
  const paths = parsed?.toolsSettings?.fs_write?.allowedPaths;
  if (!isDeepStrictEqual(paths, ALLOWED_PATHS)) {
    return { ok: false, failed: "allowedPaths" };
  }
  return { ok: true, failed: null };
}

function main() {
  let text;
  try {
    text = readFileSync(AGENT_FILE, "utf8");
  } catch {
    console.error("agent file check failed: read");
    process.exit(1);
  }
  const result = checkAgentFile(text);
  if (!result.ok) {
    console.error(`agent file check failed: ${result.failed}`);
    process.exit(1);
  }
  console.log("agent file check passed");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
