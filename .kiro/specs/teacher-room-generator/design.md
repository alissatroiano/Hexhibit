# Design Document

## Overview

The Teacher Room Generator adds one scoped, teacher-only server-side path to an otherwise fully static game. A teacher visits `teacher.html`, types a `Theme_Prompt` and a `Teacher_Passphrase`, and submits. A small Netlify Function (`Generation_Gateway`) checks the passphrase, validates and rate-limits the request, and dispatches a GitHub Actions workflow (`Generation_Workflow`) that runs the `museum-curator` Kiro CLI agent in headless (non-interactive) mode. The workflow validates the agent's output with `node --test`, then publishes it to `content/generated/<Job_Id>.json`. `teacher.html` polls the gateway for status and, once the published file is confirmed reachable, links to `play.html?exhibition=content/generated/<Job_Id>.json`. The student-facing game (`index.html`, `play.html`) never calls the gateway and is unaffected whether the gateway exists, is deployed, or is down.

Every new piece of logic that can be expressed as a pure function (prompt validation, Job_Id validation, passphrase comparison, instruction-template construction, path building, rate-limit resolution) is written and tested as a pure function runnable under `node --test`, independent of Netlify, GitHub, or Kiro CLI. This follows the same pattern as `assets/js/content.js` and `assets/js/random.js`.

### Scope boundaries respected

- No framework, bundler or build step anywhere, including the new server code.
- No runtime dependency, and no dev dependency beyond the existing dev-only `fast-check`. The gateway and workflow scripts use only the Node.js standard library (`node:crypto`, `node:fs` where needed) and the platform `fetch`. Tests use the existing dev-only `fast-check` ^4 already listed in `package.json` `devDependencies`. The workflow runs `npm ci` and then `node --test`. The browser pages and the Netlify function never import `fast-check`.
- The existing `?exhibition=` path-safety rules in `assets/js/content.js` and `assets/js/image.js` are not modified. A `Published_Exhibition` is loaded through the unmodified `resolveExhibitionPath` / `loadExhibition` / `validateExhibition` pipeline.
- `index.html`, `play.html`, `assets/js/back-guard.js`, and `assets/js/session.js` (the `hexhibit.session.v1` sessionStorage lock-in) are untouched.
- The `museum-curator` agent definition at `.kiro/agents/museum-curator.json` is left as-is for its existing (interactive/editor) uses; generation runs use a second, narrower agent definition (see "Scoping the agent for unattended runs" below).

## Architecture

### Components

```mermaid
graph TB
    subgraph "Static site (student-facing, unchanged)"
        IDX[index.html]
        PLAY[play.html]
        CONTENT[assets/js/content.js<br/>loadExhibition, resolveExhibitionPath]
    end

    subgraph "Teacher-only client (new, static)"
        TEACH[teacher.html]
        TJS[assets/js/teacher.js]
        TCSS[assets/css/teacher.css]
        TSTR[content/teacher-ui.json<br/>strings]
    end

    subgraph "Netlify Function (new)"
        GW[Generation_Gateway<br/>netlify/functions/generate-create.js, generate-status.js]
    end

    subgraph "GitHub Actions (new)"
        WF[Generation_Workflow<br/>.github/workflows/generate-room.yml]
        AGENT[museum-curator<br/>Kiro CLI headless]
        TEST[node --test<br/>Validation_Suite + Existing_Test_Suite]
    end

    subgraph "Secret_Store"
        S1[TEACHER_PASSPHRASE]
        S2[GITHUB_DISPATCH_TOKEN]
        S3[KIRO_API_KEY]
    end

    subgraph "Repository / static host"
        GEN[content/generated/*.json]
        DEF[content/default-exhibition.json]
    end

    TEACH --> TJS
    TJS -- "POST job / GET status" --> GW
    GW -- "reads" --> S1
    GW -- "workflow_dispatch<br/>(repository_dispatch token)" --> WF
    GW -- "reads run status" --> WF
    WF -- "reads" --> S3
    WF --> AGENT
    AGENT -- "writes" --> GEN
    WF --> TEST
    TEST -- "pass" --> GEN
    WF -- "commit / PR" --> GEN

    PLAY -- "?exhibition=content/generated/..." --> CONTENT
    CONTENT -- "fallback" --> DEF
    IDX -.->|never calls| GW
    PLAY -.->|never calls| GW
```

### Sequence: one generation job

```mermaid
sequenceDiagram
    participant T as Teacher (browser)
    participant TP as teacher.html / teacher.js
    participant GW as Generation_Gateway (Netlify Function)
    participant GH as GitHub Actions API
    participant WF as Generation_Workflow
    participant K as Kiro CLI (museum-curator)
    participant Repo as Repository / static host

    T->>TP: fill Theme_Prompt + Teacher_Passphrase, submit
    TP->>TP: clear passphrase field immediately
    TP->>GW: POST /.netlify/functions/generate-create {themePrompt, passphrase}
    GW->>GW: validate origin, method, body size
    GW->>GW: digest-compare passphrase (timingSafeEqual)
    GW->>GW: validate prompt, check active-job + hourly cap
    GW->>GH: workflow_dispatch(jobId, themePrompt)
    GW-->>TP: 202 {jobId, status: "queued"}
    TP->>TP: store jobId in URL (?job=<jobId>), start polling

    loop every 5s, up to 15 min
        TP->>GW: GET /.netlify/functions/generate-status?job=<jobId>
        GW->>GH: get workflow run for jobId
        GH-->>GW: run status (queued/in_progress/completed)
        GW-->>TP: {status, path?}
    end

    WF->>K: kiro-cli chat --v3 --no-interactive --agent museum-curator-generate<br/>(instruction piped on stdin, scoped write access)
    K->>Repo: write content/generated/<jobId>.json (only file)
    WF->>WF: diff check: only the one file changed
    WF->>WF: run Validation_Suite + Existing_Test_Suite
    alt all pass
        WF->>Repo: commit/PR content/generated/<jobId>.json
        GW->>Repo: confirm same-site GET 200
        GW-->>TP: {status: "succeeded", path}
        TP->>T: show link to play.html?exhibition=content/generated/<jobId>.json
    else any failure
        WF->>WF: discard agent changes, mark run failed
        GW-->>TP: {status: "failed", reason}
        TP->>T: show failure message + Default_Exhibition link
    end
```

### Job state: where it lives

**Decision:** job state is derived from the GitHub Actions run list. The gateway stores nothing of its own. Netlify Functions are stateless between invocations, so every request recomputes what it needs from GitHub, and a cold start never loses a job.

Netlify Blobs was rejected because it is a platform API outside the Node.js standard library and `fetch` (Requirement 14.4). The cost of the chosen approach is one extra outbound call per request and a coupling to GitHub run metadata.

#### One run-list query, one constant

Every gateway call that needs run data (active-job check, hourly cap, status lookup) uses the same request shape:

```
RUNS_PER_PAGE = 100          // the GitHub API maximum
WINDOW_MINUTES = 60

GET /repos/{owner}/{repo}/actions/workflows/generate-room.yml/runs
    ?event=workflow_dispatch
    &created=>=<ISO-8601 of (now - 60 minutes)>
    &per_page=100
```

`event` and `created` are filtered server-side by GitHub, so the page holds only recent dispatched runs. At the Hourly_Cap of 10 or fewer, one page of 100 always covers the whole window.

- **Hourly cap:** reject with 429 when the number of returned runs (any conclusion) is `>= resolveHourlyCap(...)`.
- **Active-job check:** reject with 429 when any returned run has status `queued`, `waiting`, `pending`, `requested`, or `in_progress`, or is `completed` + `success` but its file is not yet reachable (the `publishing` state, see below).
- **Status lookup:** find the run with `run.display_title === "generate-room <jobId>"`.

**Accepted limitation:** a job older than 60 minutes falls outside the window and is reported as 404 (Requirement 9.13). The Teacher_Page stops polling after 15 minutes, so a live poll never reaches that age.

#### Run matching and the dispatch visibility lag

`workflow_dispatch` returns 204 with no run id, and the new run can take several seconds to appear in the run list. The gateway therefore creates the Job_Id itself and makes the workflow's `run-name:` carry it, so the run can be found later without a run id.

1. The gateway generates the Job_Id (see "Job_Id format").
2. It dispatches `generate-room.yml` on `ref` = the configured default branch with inputs `job_id` and `theme_prompt`.
3. The workflow sets `run-name: "generate-room ${{ inputs.job_id }}"`, so the run's `display_title` becomes exactly `generate-room <jobId>`.
4. Status lookup matches on that exact string. Matching is an equality check against a string the gateway built from a validated Job_Id, never a substring or pattern match.

**Status resolver when no run matches yet** (Requirements 9.11 to 9.14), as a pure function `resolveMissingRun(jobId, nowMs)`:

| Condition | Result |
|---|---|
| Creation time decodes and `now - created <= 2 minutes` | 200 `{ status: "queued" }` |
| Creation time decodes and `now - created > 2 minutes` | 404 |
| Creation time does not decode | 404 |
| Creation time is in the future by more than a small clock-skew allowance (60 s) | 404 |

#### Job_Id format

`jobId = <base36 of creation ms> + "-" + <base36 of 8 random bytes from crypto.randomBytes>`

Example shape: `lx3k9q2a-4f7a9c1e0b2d`. It uses only lowercase letters, digits and one hyphen, so it passes `validateJobId` (Requirement 9.6, 9.11). The random part makes it unguessable; the timestamp part is what lets the gateway decide "too new to be in the list" versus "gone". `decodeJobIdTime(jobId)` returns the creation time in ms, or `null` when the part before the first hyphen is not valid base36 or decodes outside a sane range.

#### Concurrency: a second job queues instead of racing

Because of the dispatch visibility lag, the active-job check can briefly miss a run that was dispatched seconds earlier, so two near-simultaneous requests could both pass it. Two mitigations were compared:

| Option | Effect |
|---|---|
| Accept the race | At most one extra job slips in within a few seconds. The hourly cap still bounds cost. No extra moving parts. |
| **Workflow `concurrency` group (recommended)** | `concurrency: { group: generate-room, cancel-in-progress: false }`. A second run waits in `pending` instead of running in parallel, so two agent runs never overlap and nothing is cancelled. |

**Decision:** use the concurrency group. The gateway's active-job check stays as the fast path that returns 429; the group is the backstop that makes the single-active-job rule hold even when the check misses a just-dispatched run. The residual race (a second job queued behind the first) is accepted and bounded by the hourly cap. A queued second job reports `queued` and later runs normally, which is correct behavior.

#### Exact status codes

All responses include `Cache-Control: no-store`. Error bodies are short JSON `{ "error": "<generic category>" }` with no credential, prompt text, or stack trace.

POST create (`/.netlify/functions/generate-create`):

| Code | When |
|---|---|
| 202 | Accepted. Body `{ "jobId": "<Job_Id>", "status": "queued" }`. |
| 400 | Body is not valid JSON, or the Theme_Prompt is invalid. |
| 401 | Passphrase does not match. Generic message. |
| 403 | `Origin` is not the deployed site origin. |
| 405 | Method is not POST. |
| 413 | Body is larger than 4096 bytes. |
| 429 | Another job is active, or the Hourly_Cap is reached. Includes `Retry-After` (seconds). |
| 502 | The GitHub API returned an error or could not be reached. |
| 503 | A required secret is missing from the Secret_Store. |

GET status (`/.netlify/functions/generate-status?job=<jobId>`):

| Code | When |
|---|---|
| 200 | Body `{ "status": "<Job_Status>", "path"?: "<same-site path>", "failureCategory"?: "<category>" }`. `path` appears only for `succeeded`; `failureCategory` only for `failed`. |
| 404 | Job_Id is malformed, unknown, or expired (see the table above). |
| 405 | Method is not GET. |
| 403 | `Origin` is not the deployed site origin, when an `Origin` header is present. |
| 502 | The GitHub API returned an error or could not be reached. |

Check order for POST: method, origin, body size, JSON parse, secrets present, passphrase, prompt validation, GitHub run-list checks, dispatch. A missing secret returns 503 before any comparison. A failed run-list call returns 502 and creates no job.

#### Mapping GitHub run fields to Job_Status

Pure function `mapRunToJobStatus(run, fileReachable)`:

| `run.status` | `run.conclusion` | `fileReachable` | Job_Status |
|---|---|---|---|
| `queued`, `waiting`, `pending`, `requested` | any | n/a | `queued` |
| `in_progress` | n/a | n/a | `running` |
| `completed` | `success` | false | `publishing` |
| `completed` | `success` | true | `succeeded` |
| `completed` | `failure`, `cancelled`, `timed_out`, or any other non-success | n/a | `failed` |

Any unrecognized `status` value is treated as `queued`, so an API addition never produces a false `succeeded`. `fileReachable` is only computed when the run is `completed` + `success`.

**Failure category source (decision):** the category is derived from `run.conclusion` alone, mapped through a fixed table: `timed_out` to `timed-out`, `cancelled` to `cancelled`, `failure` to `generation-failed`, anything else to `generation-failed`. This is the only source. It cannot contain prompt text, agent output or secrets, because it never reads logs, annotations or step summaries. The cost is that the teacher sees a coarse category (for example it cannot distinguish a validation failure from an agent failure). That is acceptable for v1; a finer category would need a trusted, allow-listed value written by the workflow, which is a possible later change.

### Scoping the agent's write access for generation runs

The existing `.kiro/agents/museum-curator.json` already restricts `fs_write` to `content/**` and `assets/images/art/**` (see `toolsSettings.fs_write.allowedPaths`). That is appropriate for interactive editing, where a human curator is meant to add images and edit any exhibition file. For unattended generation, Requirement 7.3 and 7.8 need something narrower: write access limited to exactly `content/generated/<Job_Id>.json`, and any write outside that path must cause the whole run to be discarded.

**Decision:** do both, belt-and-suspenders, because the two mechanisms fail differently:

1. **A second, generation-specific agent definition**, `.kiro/agents/museum-curator-generate.json`, cloned from `museum-curator.json` with `toolsSettings.fs_write.allowedPaths` narrowed to `["content/generated/**"]` and no `assets/images/art/**` write access (the agent reuses existing images only — Requirement 8.11 — and may still *read* `assets/images/art/**` to confirm which files exist). The fixed instruction template passed to this run also explicitly restates the one-file constraint. `museum-curator.json` is left unmodified for its existing editor use.
2. **A workflow post-run diff check**, because an agent's own tool-permission enforcement is a property of the agent runtime, not of the repository, and the design should not rely solely on it for a security property. After the Kiro CLI step exits, the workflow runs `git status --porcelain` (or `git diff --name-only`) and asserts the changed-file set is exactly `{content/generated/<Job_Id>.json}` (plus nothing, not even an untouched `assets/images/art/` addition). If the set differs, the workflow runs `git checkout -- .` / `git clean -fd` scoped to the working tree (not a destructive operation on remote history — this is a fresh, single-purpose CI checkout, not the user's working copy), sets `Job_Status` to `failed`, and does not publish.

This gives defense in depth: the narrow agent config is the first line (prevents most bad writes outright), and the diff check is the verifiable backstop the gateway's status report can actually trust (satisfies Requirement 7.8 unconditionally, independent of whether the agent runtime's own sandboxing is perfectly configured).

### Kiro CLI invocation

Source: [Kiro CLI headless mode](https://kiro.dev/docs/cli/headless/). Headless runs authenticate through the `KIRO_API_KEY` environment variable. A stored interactive login would take precedence over it, which is irrelevant on a fresh CI runner. Exact flag and tool names below are to be **verified against the installed CLI version at implementation time**.

Workflow steps for the agent run (pseudocode, not literal YAML):

```
step: Install Kiro CLI
  run: curl -fsSL https://cli.kiro.dev/install | bash
step: Check version
  run: kiro-cli --version  -> log it; fail if below MIN_KIRO_CLI_VERSION (documented in README)
step: Verify headless flags            # no KIRO_API_KEY in this step's env
  env: KIRO_RUN_FLAGS (one shared list, see below)
  run: kiro-cli --version                      -> log the version only
       kiro-cli chat --help > $RUNNER_TEMP/help.txt   (not echoed to logs)
       for each flag in the required list:
         if the flag name is absent from help.txt -> log the flag name, exit 1 (fail closed)
       check agent file .kiro/agents/museum-curator-generate.json:
         exists, parses as JSON,
         and toolsSettings.fs_write.allowedPaths deep-equals exactly ["content/generated/**"]
         otherwise log which check failed (not file contents), exit 1
step: Write instruction file
  run: node script that calls buildInstructionTemplate(JOB_ID, THEME_PROMPT)
       and writes $RUNNER_TEMP/instruction.txt
       (JOB_ID and THEME_PROMPT arrive through env vars, never through the command line)
step: Run museum-curator (headless)
  timeout-minutes: 12       # inside the 15-minute job limit, leaving time for tests and publish
  env:
    KIRO_API_KEY: ${{ secrets.<Kiro_Credential_Secret> }}   # this step only
  # flags below are the same list (KIRO_RUN_FLAGS) that "Verify headless flags" checked
  run: kiro-cli chat --v3 --no-interactive --agent museum-curator-generate \
         --trust-tools=<minimal list> [--sandbox] [--output-format stream-json] \
         < "$RUNNER_TEMP/instruction.txt"
       then check the exit code
```

Decisions and reasons:

- **Pin the harness with `--v3`.** The default harness can change between CLI releases, so the workflow names it explicitly.
- **Instruction through stdin.** Both harnesses read stdin only when no positional argument is given. The instruction text (which embeds the Theme_Prompt as a quoted data block) is written to a file by the previous step and piped in with `<`. No positional argument is built from the prompt, so the prompt never reaches a shell command line (Requirement 6.8).
- **Minimal trust list, not `--trust-all-tools`.** Trust only the read tool and the write tool. A trusted V3 tool runs on any path it asks about, so `--trust-tools` is **not** the write boundary. The real boundary is two layers: the agent definition's `fs_write` `allowedPaths` (`content/generated/**`) and the post-run git diff check. This design relies on the diff check for the unconditional guarantee.
- **`--sandbox`, optional.** If the installed version supports it, enable it so the step fails closed when the sandbox cannot start, rather than running unsandboxed.
- **`--output-format stream-json`, optional.** Lets the workflow scan for a terminal `runError` record in addition to the exit code. The scan reads only the record type, and the raw stream is not echoed to logs because it may contain prompt text.
- **Verify headless flags before the agent runs.** The verify step fails closed unless `kiro-cli chat --help` lists every flag the run step uses: `--no-interactive`, `--agent`, `--v3` (or `--agent-engine`, whichever the installed version documents), `--trust-tools`, plus `--sandbox` and `--output-format` only when the run step uses them. It also confirms the agent file exists, parses, and has `fs_write` `allowedPaths` equal to exactly `["content/generated/**"]`. It logs only flag names and the version, never help text, file contents or secrets, and `KIRO_API_KEY` is absent from its environment. Failing here means the agent never runs and no credit is spent.
- **One source for the flag list.** The required flags live in a single place, either a workflow-level env var (`KIRO_RUN_FLAGS`) or a small shared script that exports the list. The verify step checks the list, and the run step builds its command line from the same list, so the two cannot drift apart. Adding or removing a flag is a one-line change that both steps pick up.
- **Exit code.** A non-zero exit sets the job to failed and nothing is published (Requirement 7.7).
- **Version pin.** `kiro-cli --version` is logged and compared with a documented minimum, so a silent CLI change shows up in run logs instead of as odd generation output.
- **Secret scope.** `KIRO_API_KEY` appears in the `env:` of the one invocation step only (Requirement 5.3). It is not echoed and not written to files.
- **Timeouts.** The job has `timeout-minutes: 15` (Requirement 6.6). The agent step has a shorter limit (12) so the later steps still have time.

### Credential and secret handling

| Secret | Held in | Exposed to | Default name |
|---|---|---|---|
| `Teacher_Passphrase` value | Netlify environment variable | `Generation_Gateway` function only | `TEACHER_PASSPHRASE` |
| GitHub dispatch/status token | Netlify environment variable | `Generation_Gateway` function only | `GITHUB_DISPATCH_TOKEN` |
| Kiro CLI credential | GitHub Actions secret | the one Kiro CLI invocation step only | `KIRO_API_KEY` (configurable) |

None of these are read by client code. Requirement 5.6 adds a repository-wide static scan test (`test/secret-scan.test.js`, example-based, run once against the real file tree) that greps `assets/**`, `teacher.html`, and `netlify/**` for credential-shaped strings and for references to `process.env.<SECRET_NAME>` outside `netlify/functions/**`.

## Components and Interfaces

### Client: `teacher.html` / `assets/js/teacher.js` / `assets/css/teacher.css` / `content/teacher-ui.json`

Follows the existing module-per-concern pattern (`assets/js/content.js`, `assets/js/session.js`). All visible strings (labels, button text, status messages, error copy) live in `content/teacher-ui.json`, loaded and validated the same way `content.js` loads exhibition JSON — a small, separate schema-less `fetch` + shape check, with a hard-coded minimal fallback string set if the file fails to load (mirroring the "friendly error, fall back to default" pattern, scaled to a few strings).

Pure, testable functions in `teacher.js` (no DOM, no network):

```
// Input shape/validation mirrored from the gateway so the UI can fail fast (Requirement 2).
function validateThemePromptClientSide(value) -> { ok: true } | { ok: false, reason }
function charactersRemaining(value, max = 500) -> number

// URL / resume handling (Requirement 9.9)
function jobIdFromLocation(search) -> string | null
function withJobId(search, jobId) -> string   // pure string builder, used to update the address bar

// Final same-site gate before showing the play link (Requirement 10.4)
async function confirmPublished(path, fetchFn) -> boolean
  // same-origin relative fetch(path, { cache: "no-store" }); true only for HTTP 200 and a body that parses as JSON

// Polling state machine driver, given injected clock/fetch so it is testable without real timers/network
function createPoller({ jobId, getStatus, onUpdate, now, setTimer, clearTimer,
                         intervalMs = 5000, timeoutMs = 15 * 60 * 1000 })
  -> { start(), stop() }
```

DOM wiring (`renderError`, `setStatusAnnouncement` via `role="status"`, focus management on invalid controls, disabling the submit button while in flight, clearing the passphrase field synchronously on submit) is kept thin and calls only these pure functions plus two network calls (`POST /.netlify/functions/generate-create`, `GET /.netlify/functions/generate-status`). `prefers-reduced-motion` is checked once and switches the progress region to render plain status text with no animated element (Requirement 9.8), matching the existing reduced-motion handling in `corridor.js`/`flashlight.js`.

### Server: `netlify/functions/`

One Netlify Function handling two routes by method, kept in one file for simplicity (the function is small) or split into `generate.js` (POST) and `status.js` (GET) under the same directory — either is acceptable; the design assumes a split for clarity:

```
netlify/functions/
  generate-create.js   // POST /.netlify/functions/generate-create -> create a Generation_Job
  generate-status.js   // GET  /.netlify/functions/generate-status -> report Job_Status
  lib/
    validate.js        // pure: prompt + jobId validators, Hourly_Cap resolver
    auth.js             // pure: digest-based passphrase comparison
    template.js         // pure: instruction template builder + extractor (for round-trip tests)
    paths.js             // pure: content/generated/<jobId>.json path builder
    jobid.js             // pure: generateJobId, decodeJobIdTime, resolveMissingRun
    status.js            // pure: mapRunToJobStatus, failure category table, buildPublicUrl
    github.js             // impure: fetch wrappers around the GitHub REST API
```

Pure interfaces (importable and unit-testable with no network):

```
// lib/validate.js
function validateThemePrompt(value: unknown) -> { ok: true, value: string } | { ok: false, reason: string }
  // trimmed length 1..500, rejects control chars other than "\n" (Requirement 15.2, 6.2)

function validateJobId(value: unknown) -> boolean
  // lowercase letters, digits, hyphens; bounded length (Requirement 15.3, 9.6)

function resolveHourlyCap(configured: unknown) -> number
  // clamps to [5,10]; returns 5 for missing/out-of-range (Requirement 6.10, 6.11, 15.8)

// lib/auth.js
function passphrasesMatch(submitted: string, expected: string) -> boolean
  // digest both to fixed-length SHA-256 buffers, crypto.timingSafeEqual (Requirement 4.1, 15.6)

// lib/template.js
function buildInstructionTemplate(jobId: string, themePrompt: string) -> string
function extractThemePrompt(renderedTemplate: string) -> string | null
  // round trip: extractThemePrompt(buildInstructionTemplate(id, p)) === p (Requirement 15.4)

// lib/jobid.js
function generateJobId(nowMs: number, randomBytes: Uint8Array) -> string
  // base36(nowMs) + "-" + base36(random part); output always satisfies validateJobId (Requirement 9.11)
function decodeJobIdTime(jobId: string) -> number | null
  // inverse of the timestamp part; null if undecodable (Requirement 9.14)
function resolveMissingRun(jobId: string, nowMs: number) -> { found: false, status: 200, jobStatus: "queued" } | { found: false, status: 404 }
  // age <= 2 min -> queued; older, undecodable, or future beyond 60 s skew -> 404 (Requirements 9.12 to 9.14)

// lib/status.js
function mapRunToJobStatus(run: { status: string, conclusion: string | null }, fileReachable: boolean) -> Job_Status
function failureCategoryFor(conclusion: string | null) -> "timed-out" | "cancelled" | "generation-failed"
function buildPublicUrl(baseUrl: string, jobId: string) -> string | null
  // null unless base is https (or localhost/127.0.0.1 http) and jobId is valid; path from generatedExhibitionPath only

// lib/paths.js
function generatedExhibitionPath(jobId: string) -> string | null
  // returns "content/generated/<jobId>.json" iff validateJobId(jobId); else null (Requirement 15.5)
```

Impure boundary (`lib/github.js`), not property-tested, covered by a few integration-style tests with a mocked `fetch`:

```
async function dispatchWorkflow(jobId, themePrompt, { owner, repo, workflowFile, token }) -> void
// One shared query: event=workflow_dispatch, created=>=now-60min, per_page=100
async function listRecentRuns(nowMs, { owner, repo, workflowFile, token }) -> Run[]
// Pure helpers over that list (testable without network):
//   findRunForJob(runs, jobId) -> run with display_title === "generate-room " + jobId, or null
//   countRuns(runs) -> number            (hourly cap)
//   hasActiveRun(runs) -> boolean        (queued/waiting/pending/requested/in_progress)
async function checkPublished(url, fetchFn) -> boolean   // server-side GET with cache-busting query, 200 only
```

`generate-create.js` and `generate-status.js` compose these: validate method and origin, validate body size, validate prompt, compare passphrase, check `hasActiveRun`/`countRecentRuns`, then `dispatchWorkflow`; or for status, validate `jobId`, call `findRunForJob`, map its GitHub status to `Job_Status`, and for `succeeded` additionally perform the same-site `GET` check (Requirement 8.13) before reporting `succeeded` rather than `publishing`.

### Workflow: `.github/workflows/generate-room.yml`

Pseudocode of the job (not literal YAML, to keep this a design document):

```
name: generate-room
on: workflow_dispatch(inputs: job_id, theme_prompt)
run-name: "generate-room ${{ inputs.job_id }}"     # display_title is what the gateway matches
concurrency: { group: generate-room, cancel-in-progress: false }   # a second run queues, never overlaps
jobs:
  generate:
    timeout-minutes: 15                             # Requirement 6.6
    steps:
      - checkout
      - setup node; run `npm ci`                    # only packages already in package.json (Requirement 14.8)
      - write theme_prompt input to a temp file via env var (never into a command line)
      - install Kiro CLI, check version, verify headless flags and agent file, build instruction file   (see "Kiro CLI invocation")
      - run museum-curator-generate headless (KIRO_API_KEY in this step's env only)
      - diff check: changed/untracked files must equal exactly ["content/generated/<job_id>.json"]
          on mismatch: discard working-tree changes in this throwaway CI checkout, exit 1 (-> failed, Requirement 7.8)
      - run `node --test`  (Validation_Suite + Existing_Test_Suite, including test/generated-exhibitions.test.js)
          on failure: exit 1 (-> failed, Requirements 8.7, 8.8)
      - publish content/generated/<job_id>.json to Publish_Target
          if "branch": commit directly to the configured branch
          if "pull_request": open a PR with that one file (Requirement 8.12)
```

`npm ci` installs the existing dev-only `fast-check` because `node --test` needs it. Neither the browser nor the Netlify function imports it.

### Directory `content/generated/`

The directory is created in the repository with a `.gitkeep` file, so the publish step's target path exists.

- `test/exhibition-files.test.js` uses `readdirSync` on `content/` and keeps only names ending in `.json` that are not `.schema.json`. A subdirectory named `generated` and a `.gitkeep` file do not match, so that test is unchanged and ignores generated files (Requirement 8.16).
- A new `test/generated-exhibitions.test.js` lists only `*.json` files directly in `content/generated/`. It passes when the directory is absent, empty, or holds only `.gitkeep` (Requirement 8.15). For each file it runs `validateExhibition` with the puzzle registry, the "every image exists on disk and has a credit" check, the solvability, no-digit/no-doorCode and no-emoji checks, and the hint/nudge/explanation presence check (Requirements 8.9, 13.6). The shared checks are factored so the same helpers serve both test files without editing the existing file's expectations.

### Confirming the published file is reachable

A `succeeded` report means a teacher can open the room. The check happens twice, at two layers, because the host may lag the commit.

**Gateway check (server side).** Used for the `publishing` / `succeeded` decision (Requirement 8.13).

- Base URL: the `PUBLIC_SITE_URL` environment variable if set, otherwise Netlify's built-in `URL` (the main site URL).
- `DEPLOY_PRIME_URL` and `DEPLOY_URL` are **not** used. They name branch or deploy-preview URLs, which are not the production site the teacher's link targets.
- Under `netlify dev`, `URL` is the local dev server (for example `http://localhost:8888`), which serves the local working copy. A local check therefore reflects local files, not the committed branch. This is a dev-only behavior and is documented.
- The base must use `https`, except for `localhost` and `127.0.0.1`. Otherwise the check is skipped and the status stays `publishing`.
- The path is built only by `generatedExhibitionPath(jobId)`. No other part of the URL comes from request input.
- Cache choice: the server-side check appends a throwaway cache-busting query (`?_=<ms>`) and sends `Cache-Control: no-cache`, because a CDN may hold a cached 404 for a path that was just published. The query exists only on this internal request. The link given to the teacher and the `?exhibition=` value never carry a query, so they stay valid safe paths under `resolveExhibitionPath`.

**Client check (teacher's browser).** Before rendering the play link, `teacher.js` runs `confirmPublished(path, fetchFn)`, which calls a same-origin relative `fetch("content/generated/<id>.json", { cache: "no-store" })`. The link is shown only when the response is 200 and the body parses as JSON. Otherwise the page keeps showing the `publishing` message and keeps polling. This makes the last check truly same-site from the teacher's own browser, and it also covers a gateway whose base URL differs from the host the teacher is using.

**Publish_Target mismatch.** If the Publish_Target is a branch the host does not deploy, or a pull request that is not merged, the file never becomes reachable. The page stays in `publishing` until the 15-minute client timeout, then shows the Default_Exhibition link and a message that the room may be awaiting publish or merge. Documentation states that, for automatic publishing, the Publish_Target must be the branch the static host deploys from. Pull request mode is a manual publishing flow by design: the teacher or site owner merges, and the room appears after the host redeploys.

## Data Models

### Generation_Job (conceptual; not persisted as a record — derived from a GitHub Actions run)

```
JobId: string              // base36(creation ms) + "-" + base36(8 random bytes); lowercase [a-z0-9-], length-bounded
ThemePrompt: string        // 1..500 chars, validated, passed to the workflow as input only
CreatedAt: timestamp       // the run's created_at from the GitHub API
RunId: number              // GitHub Actions run id, resolved by run.display_title === "generate-room <JobId>"
Status: "queued" | "running" | "publishing" | "succeeded" | "failed"
FailureCategory?: string   // from run.conclusion only: "timed-out" | "cancelled" | "generation-failed"
PublishedPath?: string     // "content/generated/<JobId>.json", present once Status == "succeeded"
```

`Status` is computed, not stored, by `mapRunToJobStatus(run, fileReachable)`. The full mapping table, the failure-category source (derived from `run.conclusion` only), and the `fileReachable` check are defined in "Job state: where it lives" and "Confirming the published file is reachable" above.

### Candidate_Exhibition / Published_Exhibition

Reuses the existing exhibition shape defined in `content/exhibition.schema.json` exactly — no schema changes. The only new constraint, enforced by the Validation_Suite rather than the schema file (so the schema stays the single description of the shape used by both authored and generated exhibitions), is that every `image`/`hauntedImage` path must already exist under `assets/images/art/` (Requirement 7.5, 8.3, 8.10 — this already follows from the existing `isSafeArtworkImagePath` plus an added "exists on disk" check, since the generator is additionally forbidden from adding new image files).

### Teacher-UI strings (`content/teacher-ui.json`)

```
{
  "form": { "promptLabel": "...", "passphraseLabel": "...", "submitLabel": "...", "charsRemaining": "{remaining} characters left" },
  "status": { "queued": "...", "running": "...", "publishing": "...", "succeeded": "...", "failedPrefix": "..." },
  "errors": { "emptyPrompt": "...", "tooLongPrompt": "...", "emptyPassphrase": "...", "gatewayUnavailable": "...", "timeout": "..." }
}
```

Plain object, loaded once, validated by presence of the required top-level keys (not a full JSON Schema — small enough that an explicit key-presence check in `teacher.js` is proportionate, matching the "small content file" scale).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Prompt validator accepts exactly the valid range

For any string, `validateThemePrompt` accepts it if and only if its trimmed length is between 1 and 500 characters inclusive and it contains no control character other than `\n`.

**Validates: Requirements 6.2, 15.1, 15.2**

### Property 2: Job_Id validator accepts exactly the safe-token shape

For any string, `validateJobId` returns true if and only if the string is composed entirely of lowercase ASCII letters, digits, and hyphens, and its length is within the allowed bound.

**Validates: Requirements 9.6, 15.3**

### Property 3: Instruction template round trip

For any valid `Theme_Prompt` string (including one containing quote characters, backticks, newlines, or substrings that look like template delimiters), extracting the prompt from `buildInstructionTemplate(jobId, prompt)` with `extractThemePrompt` yields back the original prompt unchanged.

**Validates: Requirements 6.7, 15.4**

### Property 4: Generated-exhibition path stays safe for every accepted Job_Id

For any string accepted by `validateJobId`, `generatedExhibitionPath` produces a path of the exact form `content/generated/<jobId>.json` that, when passed through the existing Game_Loader path-safety checks (`resolveExhibitionPath` / `isSafeArtworkImagePath`-style rules), is accepted as a safe same-site relative path with no `..`, no leading slash, and no scheme.

**Validates: Requirements 10.2, 15.5**

### Property 5: Passphrase comparison is constant-shape and exact

For any pair of strings, including pairs of unequal length, `passphrasesMatch` returns `true` if and only if the two strings are identical, and the function never throws regardless of the length difference between the two inputs.

**Validates: Requirements 4.1, 15.6**

### Property 6: Hourly cap resolver always returns a value in range

For any configured value (including missing, non-numeric, negative, fractional, or out-of-[5,10]-range values), `resolveHourlyCap` returns an integer between 5 and 10 inclusive, returning exactly 5 whenever the input is missing or outside that range.

**Validates: Requirements 6.10, 6.11, 15.8**

### Property 7: Generated candidates only ever reference pre-existing, allow-listed images

For any synthetic candidate exhibition object built from the existing exhibition arbitraries (`test/helpers/arbitraries.js`) restricted to image paths drawn from a fixed allow-list of files that already exist under `assets/images/art/`, running the existing `validateExhibition` pure function plus the added "image file exists on disk" check never reports an image-related failure; and for any candidate built with one image path outside that allow-list (including a path that is otherwise syntactically valid), the existence check always reports a failure.

**Validates: Requirements 7.5, 8.3, 8.10**

Properties 1–6 and 8–11 are implemented as pure-function unit properties with no I/O. Property 7 composes the already-existing `validateExhibition` pure function (tested independently in `test/content.test.js`) with one new, narrow predicate, so it is scoped to avoid re-deriving coverage that `test/exhibition-files.test.js` and `test/content.test.js` already provide for shape/solvability/no-digit/no-emoji checks.

### Property 8: Job_Id creation-time round trip

For any creation time in a sane range and any random bytes, `generateJobId` produces a string accepted by `validateJobId`, and `decodeJobIdTime` of that string returns the original creation time.

**Validates: Requirements 9.6, 9.11, 9.14**

### Property 9: Missing-run resolution depends only on Job_Id age

For any Job_Id produced by `generateJobId(t, bytes)` and any current time `now`, `resolveMissingRun` returns 200 `queued` if and only if `0 - skew <= now - t <= 2 minutes`, and returns 404 otherwise. For any valid-shaped Job_Id whose timestamp part does not decode, it returns 404.

**Validates: Requirements 9.12, 9.13, 9.14**

### Property 10: Run-to-status mapping is total and never reports success early

For any GitHub run `status` string and `conclusion` (including unknown values and null) and either value of `fileReachable`, `mapRunToJobStatus` returns one of the five Job_Status values, returns `succeeded` only when the run is `completed` with conclusion `success` and `fileReachable` is true, and returns `failed` for every completed run whose conclusion is not `success`.

**Validates: Requirements 8.13, 9.1, 9.10, 10.6**

### Property 11: Public URL builder only produces safe URLs

For any base URL string and any Job_Id, `buildPublicUrl` returns either null or a URL whose scheme is `https` (or `http` for localhost and 127.0.0.1 only) and whose path equals `/content/generated/<jobId>.json` for a Job_Id accepted by `validateJobId`; it never returns a URL containing a query, fragment, or credentials from its inputs.

**Validates: Requirements 10.2, 10.5, 15.5**

## Error Handling

| Failure point | Detection | Response |
|---|---|---|
| Wrong/missing passphrase | `passphrasesMatch` returns false, or `Secret_Store` has none configured | 401 generic message (wrong) / 503 (unconfigured); no job created; nothing logged (Requirement 4.2, 4.5, 4.6) |
| Bad method / wrong origin | Method or `Origin` header check at function entry | 405 / 403 before any other processing (Requirement 3.5, 3.6) |
| Body too large | `Content-Length` / actual body size check | 413 before parsing (Requirement 6.1) |
| Invalid prompt | `validateThemePrompt` | 400, same rule as the client (Requirement 6.2, 6.3) |
| Job already active | `hasActiveRun` via GitHub run list (a just-dispatched run may be missed for a few seconds; the workflow `concurrency` group queues it) | 429 with `Retry-After`, no job created (Requirement 6.4) |
| GitHub API error or unreachable | `fetch` rejects or returns non-2xx | 502, no job created or status unknown (see status code tables) |
| Status request, no matching run yet | `resolveMissingRun` | 200 `queued` while the Job_Id is 2 minutes old or less, 404 after that or when the time cannot be decoded (Requirements 9.11 to 9.14) |
| Hourly cap reached | `countRecentRuns` vs `resolveHourlyCap` | 429 with a `Retry-After` hint (Requirement 6.5) |
| Unknown/malformed Job_Id on status check | `validateJobId` | 404 (Requirement 9.5) |
| Agent exits non-zero | Workflow step exit code | `failed`, no publish (Requirement 7.7) |
| Required headless flag missing or unsupported, or agent file missing, unparsable, or with `allowedPaths` other than `["content/generated/**"]` | "Verify headless flags" step (`kiro-cli chat --help`, agent file check) exits non-zero | Workflow fails before the agent runs; Job_Status `failed`, category mapped from the run conclusion (`generation-failed`); nothing published |
| Agent writes outside the one allowed path | Post-run `git status` diff check | discard changes, `failed`, no publish (Requirement 7.8) |
| Validation_Suite or Existing_Test_Suite fails | `node --test` exit code | `failed` with a short category, no publish (Requirement 8.7, 8.8) |
| Run exceeds 15 minutes | Workflow `timeout-minutes` | GitHub cancels the run; gateway maps a cancelled/timed-out run to `failed` (Requirement 6.6) |
| Published file not yet fetchable | Gateway check (base from `PUBLIC_SITE_URL` or `URL`) and the client same-origin `confirmPublished` fetch | report `publishing`, not `succeeded`, and show no link, until both return 200 with parseable JSON (Requirements 8.13, 10.4, 10.6). If the Publish_Target is never deployed, the page times out after 15 minutes with the Default_Exhibition link and an awaiting-publish message |
| Teacher polls past 15 minutes | Client-side timer in `createPoller` | stop polling, show timeout message + Default_Exhibition link (Requirement 9.4) |
| Gateway unreachable/not deployed/misconfigured | `fetch` rejects or returns non-2xx on the client | show "generation unavailable" + Default_Exhibition link; Game_Loader itself is unaffected (Requirement 3.4, 11.4) |
| `?exhibition=` target fails to fetch or fails schema validation in the browser | Existing `loadExhibition` / `validateExhibition` logic, unmodified | existing friendly-error banner, fall back to `content/default-exhibition.json` (Requirement 11.2, 11.3) |

All teacher-facing failure messages are plain language, name the failure category, suggest the Default_Exhibition as a next step, and never include a stack trace, a secret value, or raw GitHub/Kiro error text (Requirement 11.6).

## Testing Strategy

**Unit tests** (`node --test`, example-based, in `test/`):
- Gateway branch behavior keyed on method, origin, body size, missing secret, active-job conflict, and hourly-cap boundary (4096 vs 4097 bytes; cap at exactly the limit vs. one over) — concrete scenarios, not property tests, since the input space here is a small set of discrete branches (see prework classification).
- `createPoller` behavior with injected fake clock/timer: reaches `succeeded` and stops, reaches 15-minute timeout and stops with the timeout message, and behaves correctly under `prefers-reduced-motion` (no animated element rendered).
- `jobIdFromLocation` / `withJobId`: reload resumes polling only when a `job` id is present in the address; absent otherwise.
- Status-code table: one example per row of the POST and GET tables (202, 400, 401, 403, 405, 413, 429 with `Retry-After`, 502, 503, 404) with a mocked `fetch`, and `Cache-Control: no-store` on every response.
- Status-mapping table (`run.status`/`run.conclusion` + reachability result → `Job_Status`) covering each of the five states once, plus the failure-category table.
- Run matching: a mocked run list proves that only `display_title === "generate-room <jobId>"` matches (a title with the id as a substring does not), and that the list request carries `event=workflow_dispatch`, `created=>=`, and `per_page=100`.
- `confirmPublished` with a fake `fetch`: 200 with valid JSON shows the link; 404, 200 with invalid JSON, or a rejected fetch keeps the `publishing` message.
- Gateway reachability base selection: `PUBLIC_SITE_URL` wins over `URL`; `DEPLOY_PRIME_URL` and `DEPLOY_URL` are ignored; non-https non-localhost bases yield no check.
- `test/generated-exhibitions.test.js`: passes with the directory absent, empty, or holding only `.gitkeep`; fails for a generated file with a missing image file, a missing hint/nudge/explanation, a `digit` field, or an emoji. `test/exhibition-files.test.js` is not edited and does not read `content/generated/`.
- Workflow-shape check also confirms `concurrency.group: generate-room` with `cancel-in-progress: false`, `run-name` of the form `generate-room ${{ inputs.job_id }}`, `kiro-cli chat --v3 --no-interactive` with input redirected from the instruction file, no `--trust-all-tools`, `npm ci` before `node --test`, and that `fast-check` is not imported from `assets/` or `netlify/`.
- Workflow-shape check for the verify step: a "Verify headless flags" step exists after "Check version" and before the agent-run step; it has no `KIRO_API_KEY` in its `env:`; it runs `kiro-cli chat --help` and `kiro-cli --version`; the flag list comes from the one shared source (env var or script) that the run step also uses; and every flag in the run step's command line is in that list. A fixture agent file test checks that `allowedPaths` other than exactly `["content/generated/**"]` is rejected by the verify logic.
- `lib/github.js` wrappers against a mocked `fetch`, confirming the correct GitHub REST endpoints, headers, and token scope are used, and that no credential appears in a thrown error message.
- The credential/secret-env scan test (`test/secret-scan.test.js`) runs once against the real repository tree (Requirement 5.6) — this is inherently a one-shot check, not a property test.
- A workflow-shape smoke check (e.g. a YAML lint/parse test confirming `timeout-minutes: 15`, the single `KIRO_API_KEY` env scope, and that no step interpolates `theme_prompt` directly into a `run:` line) kept as a static text/pattern test in the same style as the existing `test/hygiene.test.js` scanner.
- Existing suites (`test/content.test.js`, `test/exhibition-files.test.js`, `test/hygiene.test.js`, `test/random.test.js`, `test/state.test.js`, `test/smoke.test.js`) run unmodified and must continue to pass (Requirement 14.1).

**Property-based tests** (`node --test` + the existing dev-only `fast-check`, minimum 100 iterations each, each tagged with its design property):

```
// Feature: teacher-room-generator, Property 1: For any string, validateThemePrompt accepts it
// iff trimmed length is 1..500 and it has no control character other than "\n"
fc.assert(fc.property(fc.string(), (s) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 2: For any string, validateJobId accepts it iff
// it is composed only of lowercase letters, digits and hyphens within the allowed length
fc.assert(fc.property(fc.string(), (s) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 3: For any valid Theme_Prompt, extractThemePrompt(
// buildInstructionTemplate(jobId, prompt)) === prompt
fc.assert(fc.property(validJobIdArb, themePromptArb, (id, p) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 8: For any creation time and random bytes, generateJobId
// is accepted by validateJobId and decodeJobIdTime returns the creation time
fc.assert(fc.property(fc.integer({ min: 0, max: 8e12 }), fc.uint8Array({ minLength: 8, maxLength: 8 }), (t, b) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 9: For any Job_Id and current time, resolveMissingRun
// returns queued iff the age is within 2 minutes (and not in the future beyond skew), else 404
fc.assert(fc.property(createdMsArb, fc.integer({ min: -1e6, max: 1e7 }), (t, delta) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 10: For any run status and conclusion and any reachability,
// mapRunToJobStatus is total and returns succeeded only for completed+success+reachable
fc.assert(fc.property(fc.string(), fc.option(fc.string()), fc.boolean(), (s, c, r) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 11: For any base URL and Job_Id, buildPublicUrl is null or a
// safe https (or localhost http) URL with path /content/generated/<jobId>.json and no query or fragment
fc.assert(fc.property(fc.webUrl(), fc.string(), (base, id) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 4: For any Job_Id accepted by validateJobId, the
// generated path is safe under the existing Game_Loader path-safety checks
fc.assert(fc.property(validJobIdArb, (id) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 5: For any pair of strings, passphrasesMatch returns
// true iff they are identical, and never throws (including unequal-length pairs)
fc.assert(fc.property(fc.string(), fc.string(), (a, b) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 6: For any configured value, resolveHourlyCap returns
// an integer in [5,10], defaulting to 5 when missing or out of range
fc.assert(fc.property(fc.anything(), (v) => { ... }), { numRuns: 100 });

// Feature: teacher-room-generator, Property 7: For any synthetic candidate exhibition built from
// allow-listed image paths, image validation never fails; for any with one non-allow-listed path,
// it always fails
fc.assert(fc.property(candidateExhibitionArb, (ex) => { ... }), { numRuns: 100 });
```

New arbitraries (`validJobIdArb`, `themePromptArb`, a constrained `candidateExhibitionArb` built from the existing helpers in `test/helpers/arbitraries.js`) are added to `test/helpers/arbitraries.js` rather than duplicated per test file, matching the existing convention.

## Security and Privacy

- **No personal data** is ever stored: the only persisted-adjacent data is the GitHub Actions run history itself (which the gateway queries, not writes) and the Theme_Prompt text passed as a workflow input, which contains no account identifiers the gateway introduces. The documentation (Requirement 12.5) tells teachers not to enter student names.
- **Passphrase handling:** compared only as fixed-length digests via `crypto.timingSafeEqual` (Requirement 4.1); cleared from the DOM the instant the request is sent (Requirement 4.3); never written to any storage, URL, or console (Requirement 4.4, 5.5).
- **Prompt injection containment:** the Theme_Prompt is treated as untrusted data at every boundary — quoted as a data value inside the fixed instruction template (Property 3), never interpolated into a shell command (passed via a temp file/env var only), and the fixed instruction template itself directs the agent to follow its own rules over any conflicting instruction embedded in the prompt (Requirement 13.5).
- **Write-path containment:** the generation-specific agent config restricts `fs_write` to `content/generated/**`; the workflow's post-run diff check is the independently verifiable backstop (see "Scoping the agent" above).
- **Credential isolation:** three secrets, three narrow scopes (table in "Credential and secret handling"); a static repository scan test guards against accidental leakage into client-shipped files.
- **Abuse control:** one active job at a time and a global (not per-IP) hourly cap, both derived from GitHub's own run history rather than a new store, keeping the privacy surface at zero added state (Requirement 12.1, 12.2).
