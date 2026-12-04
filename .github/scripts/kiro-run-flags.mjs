// The single shared list of Kiro CLI flags for the generation workflow.
// verify-headless.mjs checks this list against `kiro-cli chat --help`, and the run
// step builds its command line from the same list, so the two cannot drift apart.
// Add --sandbox or --output-format here only when the run step actually uses them.

// Headless mode shipped in Kiro CLI 2.0.0.
export const MIN_KIRO_CLI_VERSION = '2.0.0';

export const AGENT_NAME = 'museum-curator-generate';

// Read and write only. A trusted tool runs on any path, so this is not the write
// boundary: the agent's fs_write allowedPaths and the post-run diff check are.
// Tool names must be confirmed against the installed CLI version.
export const TRUSTED_TOOLS = 'fs_read,fs_write';

// Flags that must appear in `kiro-cli chat --help`.
export const REQUIRED_FLAGS = Object.freeze([
  '--no-interactive',
  '--agent',
  '--v3',
  '--trust-tools',
]);

/** Argument list for `kiro-cli`, built from REQUIRED_FLAGS so it matches what was verified. */
export function buildRunArgs() {
  const values = {
    '--agent': AGENT_NAME,
    '--trust-tools': TRUSTED_TOOLS,
  };
  const args = ['chat'];
  for (const flag of REQUIRED_FLAGS) {
    if (Object.hasOwn(values, flag)) args.push(`${flag}=${values[flag]}`);
    else args.push(flag);
  }
  return args;
}
