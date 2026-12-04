// Fails closed unless the installed Kiro CLI is new enough and lists every required flag.
// Logs only flag names and the version, never help text.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { REQUIRED_FLAGS, MIN_KIRO_CLI_VERSION } from './kiro-run-flags.mjs';

const FLAG_BOUNDARY = '[A-Za-z0-9_-]';

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Flags absent from the help text. Non-string help text means every flag is missing. */
export function missingFlags(helpText, flags) {
  const list = Array.isArray(flags) ? flags : [];
  if (typeof helpText !== 'string') return [...list];
  return list.filter((flag) => {
    if (typeof flag !== 'string' || flag === '') return true;
    // Whole-token match so "--agent" is not satisfied by "--agent-engine".
    const pattern = new RegExp(`(?<!${FLAG_BOUNDARY})${escapeRegExp(flag)}(?!${FLAG_BOUNDARY})`);
    return !pattern.test(helpText);
  });
}

function parseVersion(text) {
  if (typeof text !== 'string') return null;
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** True only when both versions parse and version >= min. */
export function meetsMinVersion(version, min) {
  const have = parseVersion(version);
  const need = parseVersion(min);
  if (!have || !need) return false;
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== need[i]) return have[i] > need[i];
  }
  return true;
}

function run(args) {
  return execFileSync('kiro-cli', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function main() {
  let version;
  let help;
  try {
    version = run(['--version']).trim();
    help = run(['chat', '--help']);
  } catch {
    console.error('verify-headless: could not run kiro-cli');
    return 1;
  }
  console.log(`kiro-cli version: ${version}`);
  if (!meetsMinVersion(version, MIN_KIRO_CLI_VERSION)) {
    console.error(`verify-headless: version is below ${MIN_KIRO_CLI_VERSION}`);
    return 1;
  }
  const missing = missingFlags(help, REQUIRED_FLAGS);
  if (missing.length > 0) {
    for (const flag of missing) console.error(`verify-headless: missing flag ${flag}`);
    return 1;
  }
  console.log('verify-headless: all required flags present');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
