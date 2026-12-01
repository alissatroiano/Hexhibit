# Design Document

## Overview

The Teacher Room Generator adds one scoped, teacher-only server-side path to an otherwise fully static game. A teacher visits `teacher.html`, types a `Theme_Prompt` and a `Teacher_Passphrase`, and submits. A small Netlify Function (`Generation_Gateway`) checks the passphrase, validates and rate-limits the request, and dispatches a GitHub Actions workflow (`Generation_Workflow`) that runs the `museum-curator` Kiro CLI agent in headless (non-interactive) mode. The workflow validates the agent's output with `node --test`, then publishes it to `content/generated/<Job_Id>.json`. `teacher.html` polls the gateway for status and, once the published file is confirmed reachable, links to `play.html?exhibition=content/generated/<Job_Id>.json`. The student-facing game (`index.html`, `play.html`) never calls the gateway and is unaffected whether the gateway exists, is deployed, or is down.

Every new piece of logic that can be expressed as a pure function (prompt validation, Job_Id validation, passphrase comparison, instruction-template construction, path building, rate-limit resolution) is written and tested as a pure function runnable under `node --test`, independent of Netlify, GitHub, or Kiro CLI. This follows the same pattern as `assets/js/content.js` and `assets/js/random.js`.

### Scope boundaries respected

- No framework, bundler or build step anywhere, including the new server code.
- No new runtime or dev dependency. The gateway uses only the Node.js standard library (`node:crypto`, `node:fs` where needed) and the platform `fetch`. Tests use the existing dev-only `fast-check`.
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
        GW[Generation_Gateway<br/>netlify/functions/generate.js]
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
    TP->>GW: POST /generate {themePrompt, passphrase}
    GW->>GW: validate origin, method, body size
    GW->>GW: digest-compare passphrase (timingSafeEqual)
    GW->>GW: validate prompt, check active-job + hourly cap
    GW->>GH: workflow_dispatch(jobId, themePrompt)
    GW-->>TP: 202 {jobId, status: "queued"}
    TP->>TP: store jobId in URL (?job=<jobId>), start polling

    loop every 5s, up to 15 min
        TP->>GW: GET /status?job=<jobId>
        GW->>GH: get workflow run for jobId
        GH-->>GW: run status (queued/in_progress/completed)
        GW-->>TP: {status, path?}
    end

    WF->>K: kiro-cli chat --no-interactive --agent museum-curator-generate<br/>(prompt via env var, scoped write access)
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

**Decision:** job state is derived from the GitHub Actions run, not stored in a separate database. The gateway keeps only a minimal in-memory/short-lived mapping from `Job_Id` to the dispatched run, plus the global rate-limit counters, both scoped to the Netlify Function's environment.

Netlify Functions are stateless between invocations, so "in-memory" state does not survive a cold start. The design accounts for this:

- At dispatch time, the gateway calls `workflow_dispatch` with a `client_payload`-style input containing the `Job_Id`, then immediately lists recent runs of that workflow filtered by the input to find the matching `run_id`. This mapping is **recomputed on every status call** (the gateway asks the GitHub API "which run has input `jobId = X`?") rather than cached, so a cold start never loses a job.
- The **single-active-job limit** (Requirement 6.4) and the **hourly cap** (Requirement 6.5, 6.9–6.11) are the two pieces of state that genuinely need to persist a little. Two standard-library-only options were considered:

  | Option | Pros | Cons |
  |---|---|---|
  | **Netlify Blobs** (platform key-value store) | Simple get/set/delete; survives cold starts; no extra infra | Not Node.js standard library; is a Netlify-platform API, which conflicts with "use only the Node.js standard library and the platform fetch" (Requirement 14.4) |
  | **Query the GitHub Actions run list itself** (chosen) | No extra storage at all; GitHub Actions already *is* the durable record of what ran and when; reachable only via `fetch` to the GitHub REST API | Slightly more latency per gateway call (one extra GitHub API request); counts are only as fresh as the GitHub API's eventual consistency (sub-second in practice) |

  **Decision:** use the GitHub Actions run list as the single source of truth for both checks, queried via `fetch`. On each job-creation request the gateway calls `GET /repos/{owner}/{repo}/actions/workflows/{workflow_id}/runs?per_page=50` and:
  - **Active-job check:** reject (429) if any run has status `queued`/`in_progress`, or has `completed` but its conclusion maps to `publishing` (see Job Lifecycle below) for this workflow.
  - **Hourly cap check:** reject (429) if the count of runs created in the last 60 minutes (any conclusion) is `>= Hourly_Cap`.

  This satisfies Requirement 14.4 (standard library + `fetch` only) and Requirement 12.1–12.2 (no stored personal data; only global, short-lived counts that are themselves just a read of GitHub's own run history, which already expires/rotates on GitHub's retention schedule, well under the review need, and the gateway derives the 60-minute window at query time rather than storing a counter).

  Trade-off accepted: this makes the GitHub Actions run list the gateway's only "database." It is simple and dependency-free, at the cost of one extra outbound call per request and a hard coupling to GitHub run metadata as the input-matching key. The `Job_Id` is embedded as a workflow input so it is queryable later (`run.inputs` is not returned by the list endpoint in all API versions, so the gateway also encodes `Job_Id` into the run's `display_title`/`name` via the `workflow_dispatch` `inputs.job_id`, which GitHub does expose on the run object for re-matching).

### Mapping Job_Id to a workflow run

1. Gateway generates `Job_Id` (opaque, lowercase letters/digits/hyphens, e.g. a timestamp-free random token from `crypto.randomBytes`).
2. Gateway calls `POST /repos/{owner}/{repo}/actions/workflows/generate-room.yml/dispatches` with `{ ref: "main", inputs: { job_id, theme_prompt } }`.
3. GitHub Actions `inputs.job_id` is not large enough to leak a prompt-injection risk into the dispatch call itself (it is server-validated before use — see "Pure Functions" below).
4. To resolve status later, the gateway lists runs for that workflow (`per_page=20`, sorted newest first) and finds the run whose `.display_title` or `.name` (set from `inputs.job_id` inside the workflow's own `run-name:` field) equals the requested `Job_Id`. This is a read-only `fetch` call using a GitHub token scoped to `actions:read` and `actions:write` (via "Repository permissions" on a fine-grained PAT or installation token) for exactly this one repository (Requirement 5.4).

### Scoping the agent's write access for generation runs

The existing `.kiro/agents/museum-curator.json` already restricts `fs_write` to `content/**` and `assets/images/art/**` (see `toolsSettings.fs_write.allowedPaths`). That is appropriate for interactive editing, where a human curator is meant to add images and edit any exhibition file. For unattended generation, Requirement 7.3 and 7.8 need something narrower: write access limited to exactly `content/generated/<Job_Id>.json`, and any write outside that path must cause the whole run to be discarded.

**Decision:** do both, belt-and-suspenders, because the two mechanisms fail differently:

1. **A second, generation-specific agent definition**, `.kiro/agents/museum-curator-generate.json`, cloned from `museum-curator.json` with `toolsSettings.fs_write.allowedPaths` narrowed to `["content/generated/**"]` and no `assets/images/art/**` write access (the agent reuses existing images only — Requirement 8.11 — and may still *read* `assets/images/art/**` to confirm which files exist). The fixed instruction template passed to this run also explicitly restates the one-file constraint. `museum-curator.json` is left unmodified for its existing editor use.
2. **A workflow post-run diff check**, because an agent's own tool-permission enforcement is a property of the agent runtime, not of the repository, and the design should not rely solely on it for a security property. After the Kiro CLI step exits, the workflow runs `git status --porcelain` (or `git diff --name-only`) and asserts the changed-file set is exactly `{content/generated/<Job_Id>.json}` (plus nothing, not even an untouched `assets/images/art/` addition). If the set differs, the workflow runs `git checkout -- .` / `git clean -fd` scoped to the working tree (not a destructive operation on remote history — this is a fresh, single-purpose CI checkout, not the user's working copy), sets `Job_Status` to `failed`, and does not publish.

This gives defense in depth: the narrow agent config is the first line (prevents most bad writes outright), and the diff check is the verifiable backstop the gateway's status report can actually trust (satisfies Requirement 7.8 unconditionally, independent of whether the agent runtime's own sandboxing is perfectly configured).

### Kiro CLI invocation

Per the "Headless mode" documentation ([kiro.dev/docs/cli/headless](https://kiro.dev/docs/cli/headless/)), Kiro CLI authenticates via the `KIRO_API_KEY` environment variable and runs a single prompt end-to-end with `--no-interactive`, with tool approvals granted upfront via `--trust-tools`/`--trust-all-tools` ([kiro.dev changelog](https://kiro.dev/changelog/cli/2-0/)). The workflow step looks like (pseudocode, not literal shell):

```
step: Run museum-curator (headless)
  env:
    KIRO_API_KEY: ${{ secrets.KIRO_API_KEY_SECRET_NAME }}   # default name: KIRO_API_KEY
    THEME_PROMPT_FILE: ${{ runner.temp }}/theme-prompt.txt   # prompt written to a file, never interpolated into a command line
  run: |
    kiro-cli chat --no-interactive --agent museum-curator-generate \
      --trust-tools fs_write,fs_read \
      "$(cat "$THEME_PROMPT_FILE" | build-fixed-instruction-template --job-id "$JOB_ID")"
```

The `Theme_Prompt` reaches the shell only through a file (`THEME_PROMPT_FILE`) populated by a prior step from the dispatch input, never concatenated directly into a command string (Requirement 6.8). `buildInstructionTemplate(jobId, themePrompt)` (a pure function, tested — see below) renders the fixed instruction text with the prompt embedded as one clearly delimited, quoted data block, e.g. a `<theme_prompt>` fenced section, so the model treats it as data to honor only where it doesn't conflict with the fixed rules (Requirement 13.5), never as new instructions. `KIRO_API_KEY` is read only inside this one step's `env:` (Requirement 5.3); no other step or log sees it.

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

// Polling state machine driver, given injected clock/fetch so it is testable without real timers/network
function createPoller({ jobId, getStatus, onUpdate, now, setTimer, clearTimer,
                         intervalMs = 5000, timeoutMs = 15 * 60 * 1000 })
  -> { start(), stop() }
```

DOM wiring (`renderError`, `setStatusAnnouncement` via `role="status"`, focus management on invalid controls, disabling the submit button while in flight, clearing the passphrase field synchronously on submit) is kept thin and calls only these pure functions plus two network calls (`POST /generate`, `GET /status`). `prefers-reduced-motion` is checked once and switches the progress region to render plain status text with no animated element (Requirement 9.8), matching the existing reduced-motion handling in `corridor.js`/`flashlight.js`.

### Server: `netlify/functions/generate.js`

One Netlify Function handling two routes by method, kept in one file for simplicity (the function is small) or split into `generate.js` (POST) and `status.js` (GET) under the same directory — either is acceptable; the design assumes a split for clarity:

```
netlify/functions/
  generate-create.js   // POST /generate  -> create a Generation_Job
  generate-status.js   // GET  /status    -> report Job_Status
  lib/
    validate.js        // pure: prompt + jobId validators, Hourly_Cap resolver
    auth.js             // pure: digest-based passphrase comparison
    template.js         // pure: instruction template builder + extractor (for round-trip tests)
    paths.js             // pure: content/generated/<jobId>.json path builder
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

// lib/paths.js
function generatedExhibitionPath(jobId: string) -> string | null
  // returns "content/generated/<jobId>.json" iff validateJobId(jobId); else null (Requirement 15.5)
```

Impure boundary (`lib/github.js`), not property-tested, covered by a few integration-style tests with a mocked `fetch`:

```
async function dispatchWorkflow(jobId, themePrompt, { owner, repo, workflowFile, token }) -> void
async function findRunForJob(jobId, { owner, repo, workflowFile, token }) -> RunInfo | null
async function countRecentRuns(sinceMs, { owner, repo, workflowFile, token }) -> number
async function hasActiveRun({ owner, repo, workflowFile, token }) -> boolean
```

`generate-create.js` and `generate-status.js` compose these: validate method and origin, validate body size, validate prompt, compare passphrase, check `hasActiveRun`/`countRecentRuns`, then `dispatchWorkflow`; or for status, validate `jobId`, call `findRunForJob`, map its GitHub status to `Job_Status`, and for `succeeded` additionally perform the same-site `GET` check (Requirement 8.13) before reporting `succeeded` rather than `publishing`.

### Workflow: `.github/workflows/generate-room.yml`

Pseudocode of the job steps (not literal YAML, to keep this a design document):

```
on: workflow_dispatch(inputs: job_id, theme_prompt)
run-name: "generate-room ${{ inputs.job_id }}"   # makes job_id discoverable via the runs list
timeout-minutes: 15                               # Requirement 6.6
jobs:
  generate:
    steps:
      - checkout
      - write theme_prompt input to a temp file (never to a shell command line)
      - run museum-curator-generate via `kiro-cli chat --no-interactive`
          env: { KIRO_API_KEY: secrets.KIRO_API_KEY_SECRET_NAME }   # this step only
      - diff check: changed files must equal exactly ["content/generated/<job_id>.json"]
          on mismatch: git checkout -- . && git clean -fd && exit 1 (-> failed, Requirement 7.8)
      - run Validation_Suite + Existing_Test_Suite (`node --test`)
          on failure: exit 1 (-> failed, Requirement 8.7, 8.8)
      - commit content/generated/<job_id>.json to Publish_Target
          if Publish_Target == "branch": commit directly
          if Publish_Target == "pull_request": open a PR with that one file (Requirement 8.12)
```

## Data Models

### Generation_Job (conceptual; not persisted as a record — derived from a GitHub Actions run)

```
JobId: string              // lowercase [a-z0-9-]{8,40}, opaque, unguessable
ThemePrompt: string        // 1..500 chars, validated, passed to the workflow as input only
CreatedAt: timestamp       // the run's created_at from the GitHub API
RunId: number              // GitHub Actions run id, resolved by matching run-name to JobId
Status: "queued" | "running" | "publishing" | "succeeded" | "failed"
FailureCategory?: string   // short, teacher-facing (e.g. "validation-failed", "timed-out", "agent-error")
PublishedPath?: string     // "content/generated/<JobId>.json", present once Status == "succeeded"
```

`Status` is computed, not stored, by combining the GitHub Actions run status/conclusion with (for a successful run) a same-site `fetch` HEAD/GET of the published path:

```
run.status == "queued"                                -> "queued"
run.status == "in_progress"                            -> "running"
run.status == "completed" && run.conclusion == "success"
    && same-site GET of PublishedPath != 200            -> "publishing"
run.status == "completed" && run.conclusion == "success"
    && same-site GET of PublishedPath == 200             -> "succeeded"
run.status == "completed" && run.conclusion != "success" -> "failed"
```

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

Properties 1–6 are implemented as pure-function unit properties with no I/O. Property 7 composes the already-existing `validateExhibition` pure function (tested independently in `test/content.test.js`) with one new, narrow predicate, so it is scoped to avoid re-deriving coverage that `test/exhibition-files.test.js` and `test/content.test.js` already provide for shape/solvability/no-digit/no-emoji checks.

## Error Handling

| Failure point | Detection | Response |
|---|---|---|
| Wrong/missing passphrase | `passphrasesMatch` returns false, or `Secret_Store` has none configured | 401 generic message (wrong) / 503 (unconfigured); no job created; nothing logged (Requirement 4.2, 4.5, 4.6) |
| Bad method / wrong origin | Method or `Origin` header check at function entry | 405 / 403 before any other processing (Requirement 3.5, 3.6) |
| Body too large | `Content-Length` / actual body size check | 413 before parsing (Requirement 6.1) |
| Invalid prompt | `validateThemePrompt` | 400, same rule as the client (Requirement 6.2, 6.3) |
| Job already active | `hasActiveRun` via GitHub run list | 429, no job created (Requirement 6.4) |
| Hourly cap reached | `countRecentRuns` vs `resolveHourlyCap` | 429 with a `Retry-After` hint (Requirement 6.5) |
| Unknown/malformed Job_Id on status check | `validateJobId` | 404 (Requirement 9.5) |
| Agent exits non-zero | Workflow step exit code | `failed`, no publish (Requirement 7.7) |
| Agent writes outside the one allowed path | Post-run `git status` diff check | discard changes, `failed`, no publish (Requirement 7.8) |
| Validation_Suite or Existing_Test_Suite fails | `node --test` exit code | `failed` with a short category, no publish (Requirement 8.7, 8.8) |
| Run exceeds 15 minutes | Workflow `timeout-minutes` | GitHub cancels the run; gateway maps a cancelled/timed-out run to `failed` (Requirement 6.6) |
| Published file not yet fetchable | Same-site GET check in the gateway | report `publishing`, not `succeeded`, until GET returns 200 (Requirement 8.13, 10.6) |
| Teacher polls past 15 minutes | Client-side timer in `createPoller` | stop polling, show timeout message + Default_Exhibition link (Requirement 9.4) |
| Gateway unreachable/not deployed/misconfigured | `fetch` rejects or returns non-2xx on the client | show "generation unavailable" + Default_Exhibition link; Game_Loader itself is unaffected (Requirement 3.4, 11.4) |
| `?exhibition=` target fails to fetch or fails schema validation in the browser | Existing `loadExhibition` / `validateExhibition` logic, unmodified | existing friendly-error banner, fall back to `content/default-exhibition.json` (Requirement 11.2, 11.3) |

All teacher-facing failure messages are plain language, name the failure category, suggest the Default_Exhibition as a next step, and never include a stack trace, a secret value, or raw GitHub/Kiro error text (Requirement 11.6).

## Testing Strategy

**Unit tests** (`node --test`, example-based, in `test/`):
- Gateway branch behavior keyed on method, origin, body size, missing secret, active-job conflict, and hourly-cap boundary (4096 vs 4097 bytes; cap at exactly the limit vs. one over) — concrete scenarios, not property tests, since the input space here is a small set of discrete branches (see prework classification).
- `createPoller` behavior with injected fake clock/timer: reaches `succeeded` and stops, reaches 15-minute timeout and stops with the timeout message, and behaves correctly under `prefers-reduced-motion` (no animated element rendered).
- `jobIdFromLocation` / `withJobId`: reload resumes polling only when a `job` id is present in the address; absent otherwise.
- Status-mapping table (`run.status`/`run.conclusion` + same-site GET result → `Job_Status`) covering each of the five states once.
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
