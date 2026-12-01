// Passes only when the working tree differs from HEAD by exactly one file:
// content/generated/<jobId>.json (modified, added or untracked).
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { generatedExhibitionPath } from '../../netlify/functions/lib/paths.js';

const STATUS_PREFIX_LENGTH = 3; // "XY " before the path

/**
 * Pure check over `git status --porcelain --untracked-files=all` output.
 * Renames, quoted paths, extra files and empty output all fail.
 */
export function changedFilesAllowed(porcelainText, jobId) {
  const expected = generatedExhibitionPath(jobId);
  if (expected === null || typeof porcelainText !== 'string') return false;
  const lines = porcelainText.split(/\r?\n/).filter((line) => line !== '');
  if (lines.length !== 1) return false;
  const line = lines[0];
  if (line.length <= STATUS_PREFIX_LENGTH || line[2] !== ' ') return false;
  const status = line.slice(0, 2);
  // Deleted, renamed, copied or conflicted entries are never the one allowed new file.
  if (/[DRCU]/.test(status)) return false;
  return line.slice(STATUS_PREFIX_LENGTH) === expected;
}

function main(env) {
  let output;
  try {
    output = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {
      encoding: 'utf8',
    });
  } catch {
    console.error('check-diff: could not run git status');
    return 1;
  }
  if (!changedFilesAllowed(output, env.JOB_ID)) {
    console.error('check-diff: changed files are not exactly the one allowed exhibition file');
    return 1;
  }
  console.log('check-diff: only the allowed exhibition file changed');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.env);
}
