# Implementation Plan: Teacher Room Generator

## Overview

The design is written in JavaScript (ES modules, Node standard library, platform `fetch`), so no language question applies. The plan builds the pure gateway logic first, then the Netlify function handler, the generated-exhibition tests, the generation agent definition, the GitHub Actions workflow and its helper scripts, the teacher client, the security scan, and the README. Every task adds no runtime dependency and no new dev dependency. Property tests use the existing dev-only `fast-check` ^4 and live only under `test/`.

Files that must stay unchanged: `index.html`, `play.html`, `assets/js/back-guard.js`, `assets/js/session.js`, `assets/js/content.js`, `assets/js/image.js`, `.kiro/agents/museum-curator.json`, `test/exhibition-files.test.js`, and `test/hygiene.test.js`. New files must pass the existing `test/hygiene.test.js` scanners (for example the no-emoji check).

## Tasks

- [x] 1. Pure gateway modules under `netlify/functions/lib/`
  - [x] 1.1 Create `lib/validate.js` and the shared test arbitraries
    - Implement `validateThemePrompt` (trimmed length 1 to 500, no control characters except `\n`), `validateJobId` (lowercase letters, digits, hyphens, bounded length) and `resolveHourlyCap` (integer 5 to 10, default 5 for missing, non-numeric, fractional or out-of-range values)
    - Add `validJobIdArb`, `themePromptArb`, `createdMsArb` and a constrained `candidateExhibitionArb` (image paths drawn from an allow-list of files that exist under `assets/images/art/`) to `test/helpers/arbitraries.js`, without changing existing exports
    - _Requirements: 6.2, 6.3, 6.10, 6.11, 9.6, 15.1, 15.2, 15.3, 15.8_

  - [ ]* 1.2 Write property tests for the validators
    - Create `test/gateway-validate.test.js` with at least 100 runs per property
    - **Property 1: Prompt validator accepts exactly the valid range**
    - **Property 2: Job_Id validator accepts exactly the safe-token shape**
    - **Property 6: Hourly cap resolver always returns a value in range**
    - **Validates: Requirements 6.2, 6.10, 6.11, 9.6, 15.2, 15.3, 15.8**

  - [x] 1.3 Create `lib/jobid.js` and `lib/paths.js`
    - `generateJobId(nowMs, randomBytes)` returns `base36(nowMs) + "-" + base36(random part)` and always satisfies `validateJobId`
    - `decodeJobIdTime(jobId)` returns the creation time in ms, or `null` when the part before the first hyphen is not valid base36 or decodes outside a sane range
    - `resolveMissingRun(jobId, nowMs)` with no visible run: 200 `queued` when age is at most 2 minutes (and not in the future beyond the 60 s clock-skew allowance), 404 when older than 2 minutes, 404 when the time cannot be decoded, 404 when the time is in the future beyond the skew
    - `generatedExhibitionPath(jobId)` returns `content/generated/<jobId>.json` only for an accepted Job_Id, otherwise `null`
    - Export the constants (2-minute window, 60 s skew) by name
    - _Requirements: 9.6, 9.11, 9.12, 9.13, 9.14, 15.3, 15.5_

  - [ ]* 1.4 Write property tests for Job_Id, missing-run resolution and path safety
    - Create `test/gateway-jobid.test.js`
    - **Property 8: Job_Id creation-time round trip**
    - **Property 9: Missing-run resolution depends only on Job_Id age**
    - **Property 4: Generated-exhibition path stays safe for every accepted Job_Id** (feed the path to the unmodified `resolveExhibitionPath` from `assets/js/content.js`)
    - Add example tests for the four edge cases: age at most 2 minutes returns 200 queued, older returns 404, undecodable time returns 404, future beyond skew returns 404
    - **Validates: Requirements 9.11, 9.12, 9.13, 9.14, 10.2, 15.5**

  - [x] 1.5 Create `lib/auth.js` and `lib/template.js`
    - `passphrasesMatch(submitted, expected)` hashes both with SHA-256 to fixed-length digests and compares with `crypto.timingSafeEqual`; never throws on unequal lengths or non-string input
    - `buildInstructionTemplate(jobId, themePrompt)` emits the fixed instruction text: write exactly one file at `content/generated/<jobId>.json`, 3 to 6 artworks, no digits or `doorCode`, no emoji, only existing `assets/images/art/` paths and no new images, plant the puzzle detail in `curatorNote` and `lesson`, give each puzzle a hint, nudge and one-line explanation, verify facts and say when a fact is unknown, spooky but friendly tone with no gore, and the template wins over conflicting text in the prompt. The prompt appears only as one quoted data value (JSON-encoded string between fixed delimiters)
    - `extractThemePrompt(rendered)` is the inverse, returning `null` on a malformed template
    - _Requirements: 4.1, 6.7, 7.4, 7.5, 13.1, 13.2, 13.3, 13.4, 13.5, 15.4, 15.6_

  - [ ]* 1.6 Write property tests for passphrase comparison and the template round trip
    - Create `test/gateway-auth-template.test.js`
    - **Property 5: Passphrase comparison is constant-shape and exact**
    - **Property 3: Instruction template round trip** (prompts with quotes, backticks, newlines and delimiter-like text)
    - Add example tests that the template contains each required directive from Requirements 7.5 and 13.1 to 13.5
    - **Validates: Requirements 4.1, 6.7, 15.4, 15.6**

  - [x] 1.7 Create `lib/status.js`
    - `mapRunToJobStatus(run, fileReachable)` per the design table: `queued`, `waiting`, `pending`, `requested` and any unknown status map to `queued`; `in_progress` maps to `running`; `completed` + `success` maps to `publishing` or `succeeded` by `fileReachable`; every other completed conclusion maps to `failed`
    - `failureCategoryFor(conclusion)` returns `timed-out`, `cancelled` or `generation-failed` from the conclusion only
    - `resolvePublicBaseUrl(env)` uses `PUBLIC_SITE_URL` if set, else Netlify `URL`, and never reads `DEPLOY_PRIME_URL` or `DEPLOY_URL`; comment the `netlify dev` caveat (a local `URL` serves the local working copy)
    - `buildPublicUrl(baseUrl, jobId)` returns `null` unless the base is `https` (or `http` for `localhost` and `127.0.0.1` only) and the Job_Id is valid; the path comes only from `generatedExhibitionPath`; no query, fragment or credentials
    - _Requirements: 8.13, 9.1, 9.10, 10.2, 10.5, 10.6, 15.5_

  - [ ]* 1.8 Write tests for status mapping and public URL building
    - Create `test/gateway-status.test.js`
    - **Property 10: Run-to-status mapping is total and never reports success early**
    - **Property 11: Public URL builder only produces safe URLs**
    - Example tests: one case per row of the status table, the failure-category table, `PUBLIC_SITE_URL` wins over `URL`, `DEPLOY_PRIME_URL` and `DEPLOY_URL` are ignored, a non-https non-localhost base yields no URL
    - **Validates: Requirements 8.13, 9.1, 9.10, 10.5, 10.6**

- [x] 2. Checkpoint - pure gateway logic
  - Ensure all tests pass with `node --test`, ask the user if questions arise.

- [x] 3. Netlify function handlers with injectable dependencies
  - [x] 3.1 Create `lib/github.js` and the pure run-list helpers
    - Constants `RUNS_PER_PAGE = 100` and `WINDOW_MINUTES = 60`
    - `listRecentRuns(nowMs, config)` requests `actions/workflows/generate-room.yml/runs` with `event=workflow_dispatch`, `created=>=<ISO of now minus 60 minutes>` and `per_page=100`
    - Pure helpers: `findRunForJob` (exact equality with `display_title === "generate-room " + jobId`), `countRuns`, `hasActiveRun` (queued, waiting, pending, requested, in_progress)
    - `dispatchWorkflow(jobId, themePrompt, config)` posts `workflow_dispatch` with inputs `job_id` and `theme_prompt` on the configured default branch
    - `checkPublished(url, fetchFn)` does a GET with a throwaway `?_=<ms>` cache-busting query and `Cache-Control: no-cache`, true only for HTTP 200
    - Take `fetch` as a parameter; never include a token in an error message
    - _Requirements: 5.4, 5.5, 6.4, 6.5, 7.1, 8.13, 9.1_

  - [ ]* 3.2 Write unit tests for `lib/github.js`
    - Create `test/gateway-github.test.js` with a mocked `fetch`
    - Check the exact query string, headers and endpoint, exact-title matching (a title containing the Job_Id as a substring does not match), `hasActiveRun` including a run in `publishing` handling at the handler level, the cache-busting query only on the internal check, and that no error message contains the token
    - _Requirements: 5.5, 6.4, 6.5, 9.1_

  - [x] 3.3 Create `netlify/functions/generate-create.js` (POST)
    - Export a handler factory that takes `{ env, fetch, now, randomBytes }`
    - Check order: method (405), origin (403), body size over 4096 bytes (413), JSON parse and prompt validation (400), required secrets present (503), passphrase (401), run list (502 on failure), active job including a succeeded run whose file is not yet reachable (429 with `Retry-After`), hourly cap via `resolveHourlyCap` (429 with `Retry-After`), dispatch (502 on failure), then 202 `{ jobId, status: "queued" }`
    - Every response carries `Cache-Control: no-store`; error bodies are `{ "error": "<generic category>" }` with no secret, prompt text or stack trace
    - Never log the passphrase or prompt; never key limits on an IP address
    - _Requirements: 3.2, 3.5, 3.6, 4.1, 4.2, 4.5, 4.6, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.9, 7.1, 7.9, 12.1, 12.2_

  - [x] 3.4 Create `netlify/functions/generate-status.js` (GET)
    - Check order: method (405), origin when an `Origin` header is present (403), `validateJobId` (404), run list (502 on failure), `findRunForJob`; when no run matches, apply `resolveMissingRun`
    - For a `completed` + `success` run compute `fileReachable` with `checkPublished(buildPublicUrl(resolvePublicBaseUrl(env), jobId))`, skipping the check (status stays `publishing`) when no safe URL exists
    - Respond 200 `{ status, path?, failureCategory? }` with `path` only for `succeeded` and `failureCategory` only for `failed`, plus `Cache-Control: no-store`
    - _Requirements: 8.13, 9.1, 9.5, 9.6, 9.10, 9.11, 9.12, 9.13, 9.14, 10.4, 10.5, 10.6_

  - [ ]* 3.5 Write unit tests for the create handler
    - Create `test/gateway-create.test.js` with injected fake `env`, `fetch` and clock
    - One test per status row: 202, 400 (bad JSON, bad prompt), 401, 403, 405, 413 (4096 bytes accepted, 4097 rejected), 429 with `Retry-After` (active job, active job in `publishing`, hourly cap at the limit versus one below), 502 (run list fails, dispatch fails), 503 (each missing secret)
    - Assert `Cache-Control: no-store` on every response, the dispatch body carries `job_id` and `theme_prompt` only, a 401 or 503 creates no job, and no response or logged value contains the passphrase, token or prompt
    - _Requirements: 3.2, 3.5, 3.6, 4.2, 4.5, 4.6, 5.5, 6.1, 6.2, 6.4, 6.5, 6.9, 6.10, 6.11, 7.1_

  - [ ]* 3.6 Write unit tests for the status handler
    - Create `test/gateway-status-handler.test.js`
    - One test per branch: 200 for each of queued, running, publishing, succeeded (with `path`), failed (with `failureCategory`); 404 for a malformed Job_Id; the four missing-run cases (200 queued at 2 minutes or less, 404 after, 404 undecodable, 404 future beyond skew); 405; 403; 502; reachability base selection and the skipped check for an unsafe base
    - _Requirements: 8.13, 9.1, 9.5, 9.10, 9.12, 9.13, 9.14, 10.6_

- [x] 4. Generated exhibitions directory and tests
  - [x] 4.1 Create `content/generated/.gitkeep` and the shared check helpers
    - Add `test/helpers/exhibition-checks.js` with reusable checks (`validateExhibition` with the puzzle registry, every image file exists under `assets/images/art/` and has a `credit`, every puzzle solvable from its own accepted answers, no `digit` or `doorCode` field, no emoji, hint, nudge and explanation present)
    - Do not edit `test/exhibition-files.test.js` or its expectations
    - _Requirements: 8.2, 8.3, 8.4, 8.5, 8.10, 8.11, 8.15, 8.16, 13.6_

  - [x] 4.2 Create `test/generated-exhibitions.test.js`
    - List only `*.json` files directly in `content/generated/`, passing when the directory is absent, empty, or holds only `.gitkeep`
    - Run the shared checks on every listed file
    - Add negative tests using temporary fixture files (outside the real `content/generated/`) or in-memory objects: missing image file, missing hint, missing nudge, missing explanation, a `digit` field, an emoji
    - _Requirements: 8.9, 8.10, 8.15, 13.6_

  - [ ]* 4.3 Write property test for allow-listed images
    - Create `test/generated-image-property.test.js`
    - **Property 7: Generated candidates only ever reference pre-existing, allow-listed images**
    - **Validates: Requirements 7.5, 8.3, 8.10**

  - [ ]* 4.4 Write test that the existing exhibition-files test ignores the subdirectory
    - Add a case to `test/generated-exhibitions.test.js` that applies the same top-level `content/*.json` filter used by `test/exhibition-files.test.js` and asserts that `generated`, `.gitkeep` and any generated file are not selected
    - Confirm with `git diff --exit-code -- test/exhibition-files.test.js test/hygiene.test.js` that both files are unchanged
    - _Requirements: 8.15, 8.16, 14.1_

- [x] 5. Generation-specific agent definition
  - [x] 5.1 Create `.kiro/agents/museum-curator-generate.json`
    - Clone `.kiro/agents/museum-curator.json` (read it, do not edit it) and set `toolsSettings.fs_write.allowedPaths` to exactly `["content/generated/**"]`, with no write access to `assets/images/art/**`; read access to `assets/images/art/**` stays
    - _Requirements: 7.3, 7.4, 7.8, 8.11_

  - [x] 5.2 Create the agent-file check and its fixture test
    - Add `.github/scripts/verify-agent.mjs` exporting a pure `checkAgentFile(text)` that fails unless the file parses as JSON and `allowedPaths` deep-equals `["content/generated/**"]`; it reports only which check failed, never file contents
    - Create `test/agent-file.test.js` with fixtures: the real file passes, extra paths fail, a missing key fails, invalid JSON fails
    - Assert `.kiro/agents/museum-curator.json` is unchanged with `git diff --exit-code`
    - _Requirements: 7.3, 7.8_

- [x] 6. Generation workflow and helper scripts
  - [x] 6.1 Create the workflow helper scripts under `.github/scripts/`
    - `kiro-run-flags.mjs`: the single shared list (`--no-interactive`, `--agent`, `--v3`, `--trust-tools`, plus `--sandbox` and `--output-format` only if the run step uses them), the `MIN_KIRO_CLI_VERSION` constant, and a function that builds the run argument list from the same list
    - `verify-headless.mjs`: pure `missingFlags(helpText, flags)` and `meetsMinVersion(version, min)`; fail closed, log only flag names and the version, never help text
    - `build-instruction.mjs`: reads `JOB_ID` and `THEME_PROMPT` from the environment, validates both, writes `$RUNNER_TEMP/instruction.txt` using `buildInstructionTemplate`
    - `check-diff.mjs`: pure `changedFilesAllowed(porcelainText, jobId)` that passes only when the changed and untracked set is exactly `content/generated/<jobId>.json`
    - _Requirements: 6.7, 6.8, 7.2, 7.4, 7.8_

  - [ ]* 6.2 Write unit tests for the helper scripts
    - Create `test/workflow-scripts.test.js`
    - Cover `missingFlags` (every flag present, one missing, extra output), `meetsMinVersion`, `changedFilesAllowed` (exact file passes; an extra file, a missing file, an image under `assets/images/art/`, a rename and an empty diff each fail), and `build-instruction` rejecting an invalid Job_Id or prompt
    - _Requirements: 6.8, 7.4, 7.8_

  - [x] 6.3 Create `.github/workflows/generate-room.yml`
    - Trigger `workflow_dispatch` with inputs `job_id` and `theme_prompt`; `run-name: "generate-room ${{ inputs.job_id }}"`; `concurrency: { group: generate-room, cancel-in-progress: false }`; job `timeout-minutes: 15`
    - Steps in order: checkout, setup Node and `npm ci`, install Kiro CLI, version check against the minimum, a separate "Verify headless flags" step (no `KIRO_API_KEY` in its `env:`; runs `kiro-cli --version` and `kiro-cli chat --help` to a temp file, checks every flag in the shared list with `verify-headless.mjs`, runs `verify-agent.mjs`), build the instruction file with `build-instruction.mjs` with `JOB_ID` and `THEME_PROMPT` passed only through `env:`, run `kiro-cli chat --v3 --no-interactive --agent museum-curator-generate --trust-tools=<minimal read and write list>` with stdin redirected from the instruction file (agent step `timeout-minutes: 12`, `KIRO_API_KEY` from the configurable Kiro_Credential_Secret in this step only, no `--trust-all-tools`), the `git status --porcelain` backstop with `check-diff.mjs` (on mismatch discard changes in the throwaway checkout and fail), `node --test`, then publish `content/generated/<job_id>.json` to the Publish_Target (commit to the configured branch, or open a pull request when configured)
    - No step interpolates `theme_prompt` into a `run:` line
    - Document the Publish_Target and secret-name settings in comments at the top of the file
    - _Requirements: 5.3, 6.6, 6.8, 7.1, 7.2, 7.3, 7.6, 7.7, 7.8, 8.1, 8.6, 8.7, 8.8, 8.11, 8.12, 14.4, 14.8_

  - [ ]* 6.4 Write the static workflow-shape test
    - Create `test/workflow-shape.test.js`, a text and pattern test in the style of `test/hygiene.test.js`
    - Assert: `run-name` form, `concurrency.group: generate-room` with `cancel-in-progress: false`, job `timeout-minutes: 15`, agent step `timeout-minutes: 12`, inputs `job_id` and `theme_prompt`, `npm ci` before `node --test`, a "Verify headless flags" step placed after the version check and before the agent step with no `KIRO_API_KEY` in its `env:`, the verify step runs `kiro-cli chat --help` and `kiro-cli --version`, `KIRO_API_KEY` (or the configured secret) appears only in the agent step `env:`, the run command contains `kiro-cli chat --v3 --no-interactive` with input redirected from the instruction file, every flag in the run command is in the shared flag list, no `--trust-all-tools`, no `theme_prompt` interpolated into a `run:` line, and the diff-check step comes after the agent step and before `node --test`
    - _Requirements: 5.3, 6.6, 6.8, 7.2, 7.8, 14.8_

- [x] 7. Checkpoint - gateway, generated tests, agent and workflow
  - Ensure all tests pass with `node --test`, ask the user if questions arise.

- [x] 8. Teacher client
  - [x] 8.1 Create `content/teacher-ui.json`
    - Strings for the form labels, the characters-remaining template, each status (queued, running, publishing, succeeded, failed prefix), every validation and error message (empty prompt, too long, empty passphrase, gateway unavailable, timeout, awaiting publish or merge, failure categories), and the link labels; plain-language, teacher-facing, no emoji, no stack traces
    - _Requirements: 1.4, 1.8, 11.1, 11.4, 11.6_

  - [x] 8.2 Create the pure helpers and poller in `assets/js/teacher.js`
    - `validateThemePromptClientSide`, `charactersRemaining(value, max = 500)`, `jobIdFromLocation(search)`, `withJobId(search, jobId)`, `confirmPublished(path, fetchFn)` (same-origin relative `fetch` with `cache: "no-store"`, true only for HTTP 200 and a body that parses as JSON), `createPoller({ jobId, getStatus, onUpdate, now, setTimer, clearTimer, intervalMs = 5000, timeoutMs = 15 * 60 * 1000 })`
    - A UI-strings loader that checks for the required keys and falls back to a minimal built-in string set when the file fails to load
    - Name the constants for the interval, timeout and 500-character limit
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 9.2, 9.3, 9.4, 9.9, 10.4, 10.6_

  - [ ]* 8.3 Write unit tests for the client helpers
    - Create `test/teacher-helpers.test.js` (import `assets/js/teacher.js` without DOM access at import time)
    - Cover prompt and counter boundaries, `jobIdFromLocation` and `withJobId` (resume only when `job` is present), `confirmPublished` (200 with valid JSON true; 404, invalid JSON and a rejected fetch false), the poller with a fake clock and timer (polls every 5000 ms, stops on `succeeded` and `failed`, stops at 15 minutes with the timeout result, keeps polling through `publishing`), and the strings loader fallback
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 9.2, 9.3, 9.4, 9.9, 9.10, 10.4, 10.6_

  - [x] 8.4 Create `teacher.html`, `assets/css/teacher.css` and the DOM wiring in `assets/js/teacher.js`
    - Markup: labelled Theme_Prompt textarea, password field, submit button, a character counter, an element with `role="status"` for validation and status announcements, a progress region, and the result area; strings come from `content/teacher-ui.json`
    - Styles use the existing `data-theme` tokens, Antonio and Phenomena only, 44px minimum tap targets, WCAG AA contrast, layouts for 390px, 768px and 1440px in both themes, and a `prefers-reduced-motion` rule
    - Behavior: validate on submit and focus the first invalid control; clear the passphrase field synchronously when the request is sent; never write the passphrase to `localStorage`, `sessionStorage`, cookies, the URL or the console; disable submit while the request is in flight; `POST` JSON to the create function and write `?job=<Job_Id>` to the address with `history.replaceState`; poll status; under reduced motion render progress as text only; while `publishing` show the publishing message and no link; on `succeeded` show the `play.html?exhibition=content/generated/<Job_Id>.json` link only after `confirmPublished` returns true; on `failed`, timeout (with the awaiting-publish message) or an unreachable gateway show the category message and a link to `play.html` with no `?exhibition=`; resume polling after reload only when `?job=` is present
    - Do not link `teacher.html` from `index.html`, `play.html` or the landing page
    - Comment the why for the clear-on-submit and the same-origin check
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.3, 3.4, 4.3, 4.4, 9.2, 9.3, 9.4, 9.7, 9.8, 9.9, 9.10, 10.1, 10.4, 10.6, 11.1, 11.4, 11.6, 12.3_

  - [ ]* 8.5 Write static tests for the teacher page and student pages
    - Create `test/teacher-page.test.js`
    - Assert: `teacher.html` has a visible label for each control, an element with `role="status"`, and loads only `assets/js/teacher.js` and `assets/css/teacher.css` with no third-party scripts; `index.html`, `play.html` and `assets/js/landing.js` contain no link to `teacher.html` and no reference to the gateway paths; `teacher.js` does not reference `localStorage`, `sessionStorage`, `document.cookie` or `console` with the passphrase
    - _Requirements: 1.4, 1.9, 4.4, 12.3, 12.4_

- [x] 9. Security and dependency scans
  - [x] 9.1 Create `test/secret-scan.test.js`
    - Scan `assets/`, `teacher.html`, `netlify/`, `.github/` and the workflow files for credential-shaped strings; scan client files (`assets/`, `teacher.html`) for any `process.env` reference; scan `netlify/` for secret environment variable references outside `netlify/functions/**`; verify `KIRO_API_KEY` appears only as a `secrets.` reference in the workflow and never as a literal value
    - Run the scan once against the real file tree
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6_

  - [x] 9.2 Create `test/dependency-scan.test.js`
    - Assert that no file under `assets/`, `teacher.html` or `netlify/` imports `fast-check`; that `fast-check` is imported only from files under `test/`; that `package.json` has no `dependencies` entries and no new `devDependencies` beyond the existing ones; and that files under `netlify/` import only `node:` built-ins or relative modules
    - _Requirements: 14.2, 14.4, 14.7, 15.7_

- [x] 10. Documentation
  - [x] 10.1 Update `README.md`
    - Add: the Teacher Room Generator overview and its status as a scoped exception to the "no backend" rule (teacher-only generation); the Secret_Store entries (`TEACHER_PASSPHRASE`, `GITHUB_DISPATCH_TOKEN` with the minimum token scope for dispatching and reading runs on the one repository, `KIRO_API_KEY` as the default name of the Kiro_Credential_Secret and how to configure a different name); how to deploy the Netlify functions and set `PUBLIC_SITE_URL` (and that `URL` is the fallback while `DEPLOY_PRIME_URL` and `DEPLOY_URL` are ignored, with the `netlify dev` caveat); how to run and monitor the Generation_Workflow; the Hourly_Cap setting (default 5, range 5 to 10); that the Publish_Target must be the branch the static host deploys from, that the host must rebuild or serve it before the room is fetchable, and that pull request mode is a manual publishing flow; the privacy note that the Theme_Prompt goes to the gateway and the Kiro CLI service and that teachers should not enter student names or other personal data; the minimum supported Kiro CLI version; and the "Built with Kiro" paragraph describing the non-interactive `museum-curator-generate` run
    - Update the roadmap and the structure notes for the new files
    - _Requirements: 5.7, 8.14, 12.5, 12.6, 14.5, 14.6_

- [x] 11. Final checkpoint - full test run
  - Ensure all tests pass with `node --test`, including the unchanged `test/exhibition-files.test.js` and `test/hygiene.test.js`, ask the user if questions arise.

- [~] 12. Manual browser verification of `teacher.html`
  - Serve the site with a static server and open `teacher.html`; this check is performed by a person because it covers layout, contrast and keyboard behavior that automated tests cannot judge
  - Verify at 390px, 768px and 1440px in both the light and dark themes: no horizontal scroll, labels visible, tap targets at least 44px, contrast acceptable, no console errors
  - Verify the keyboard-only flow: Tab reaches every control in reading order, an invalid submit moves focus to the first invalid control, Enter submits, status messages are announced, and the passphrase field is empty right after submit
  - Verify the unreachable-gateway path shows the unavailable message with the `play.html` default link, and that `?job=<id>` resumes polling while a plain reload does not
  - _Requirements: 1.5, 1.6, 1.7, 2.5, 2.6, 4.3, 9.8, 9.9, 11.4_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate the universal correctness properties from the design, each tagged with its property number
- Unit tests validate specific examples, status-code branches and edge cases
- Task 12 is a manual verification step requested for this feature and is the only one not automated

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.5", "1.7"] },
    { "id": 2, "tasks": ["1.4", "1.6", "1.8"] },
    { "id": 3, "tasks": ["2"] },
    { "id": 4, "tasks": ["3.1", "4.1", "5.1", "8.1"] },
    { "id": 5, "tasks": ["3.2", "3.3", "3.4", "4.2", "5.2", "6.1", "8.2"] },
    { "id": 6, "tasks": ["3.5", "3.6", "4.3", "4.4", "6.2", "6.3", "8.3"] },
    { "id": 7, "tasks": ["6.4"] },
    { "id": 8, "tasks": ["7"] },
    { "id": 9, "tasks": ["8.4"] },
    { "id": 10, "tasks": ["8.5", "9.1", "9.2"] },
    { "id": 11, "tasks": ["10.1"] },
    { "id": 12, "tasks": ["11"] },
    { "id": 13, "tasks": ["12"] }
  ]
}
```
