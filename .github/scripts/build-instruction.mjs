// Writes $RUNNER_TEMP/instruction.txt from JOB_ID and THEME_PROMPT (both arrive as env vars,
// never on a command line). Fails without echoing the prompt.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateJobId, validateThemePrompt } from '../../netlify/functions/lib/validate.js';
import { buildInstructionTemplate } from '../../netlify/functions/lib/template.js';

/** Instruction text for validated inputs, or null when either input is invalid. */
export function renderInstruction(jobId, themePrompt) {
  if (!validateJobId(jobId)) return null;
  const prompt = validateThemePrompt(themePrompt);
  if (!prompt.ok) return null;
  return buildInstructionTemplate(jobId, prompt.value);
}

function main(env) {
  const dir = env.RUNNER_TEMP;
  if (!dir) {
    console.error('build-instruction: RUNNER_TEMP is not set');
    return 1;
  }
  const text = renderInstruction(env.JOB_ID, env.THEME_PROMPT);
  if (text === null) {
    console.error('build-instruction: invalid JOB_ID or THEME_PROMPT');
    return 1;
  }
  writeFileSync(join(dir, 'instruction.txt'), text, 'utf8');
  console.log('build-instruction: wrote instruction.txt');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.env);
}
