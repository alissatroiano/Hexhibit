# Requirements Document

## Introduction

The Teacher Room Generator lets a teacher type a room theme or prompt into a small form and receive a new Hexhibit exhibition. A server-side component runs the custom Kiro CLI agent `museum-curator` in non-interactive mode to write the exhibition JSON. The result is checked with `node --test` before it is published. The game then loads the generated room through the existing `?exhibition=` mechanism. If generation, validation, or loading fails at any point, the game loads `content/default-exhibition.json`.

This feature adds the first server-side component to Hexhibit. That is a deliberate, tightly scoped exception to the steering rule "no accounts, no backend, no analytics, no tracking". The exception covers teacher-only generation. It stores no personal data, keeps all credentials in server or CI secrets, and leaves the student-facing game fully static.

The client is plain HTML, CSS and ES modules with no framework, bundler or build step. No new runtime dependencies are added without asking first.

### Assumptions

These assumptions let the requirements be written without further questions. Each is listed again under Open Questions so it can be confirmed or reversed in the design phase.

- A1: Generation runs through a single Generation_Gateway interface. Two backends sit behind it: a Netlify function that dispatches a GitHub Actions workflow. Kiro CLI runs may exceed Netlify function time limits, so the Netlify function only authorizes, validates and dispatches. The Kiro CLI run itself happens in GitHub Actions.
- A2: Generation is asynchronous. The form submits a job and then polls for status.
- A3: The teacher is authorized by a shared Teacher_Passphrase held only as a server-side secret. The teacher types it into the form for each submission. The client never stores it.
- A4: A successful generation is committed by the workflow to a dedicated branch or pull request under `content/generated/`. The exhibition goes live only when a human or a policy merges it, or when the workflow publishes it to a same-site path. The final publish step is an open question.
- A5: The generated file is served from the same site, and the game loads it with `play.html?exhibition=content/generated/<id>.json`.

### Open Questions

- Q1: Netlify function plus GitHub Actions (assumed in A1) versus GitHub Actions only, versus a Netlify background function. What is the Netlify plan's time limit for background functions?
- Q2: Authorization. Shared passphrase (A3), Netlify Identity, or a GitHub token held in CI only?
- Q3: Publish path. Commit to the main branch, open a pull request that a human merges, or upload as a workflow artifact that the function serves?
- Q4: Where does the Kiro CLI authenticate in CI, and which secret name holds its credential?
- Q5: Which rate limits are acceptable for the hosting plan, and is a per-IP or a global limit preferred?
- Q6: Should fetched image files be allowed in generated rooms, or must generated rooms reuse only images already under `assets/images/art/`? Network image downloads in CI raise licensing and size questions.

## Glossary

- **Hexhibit**: The static haunted art-history escape-room web app.
- **Teacher_Form**: The plain HTML form, served as a static page, in which a teacher enters a room theme or prompt and a Teacher_Passphrase.
- **Teacher_Page**: The static page `teacher.html` that contains the Teacher_Form and the job status display.
- **Theme_Prompt**: The free-text room theme or instructions entered by the teacher.
- **Teacher_Passphrase**: A shared secret the teacher types into the Teacher_Form to prove authorization. Its valid value exists only as a server-side secret.
- **Generation_Gateway**: The server-side Netlify function that receives generation requests, authorizes them, validates input, enforces limits, dispatches a Generation_Job, and reports job status.
- **Generation_Job**: One asynchronous run that produces one candidate exhibition from one Theme_Prompt.
- **Job_Id**: An opaque, unguessable identifier for a Generation_Job. It contains no personal data.
- **Generation_Workflow**: The GitHub Actions workflow that runs the Curator_Agent for one Generation_Job and then runs Validation_Suite.
- **Curator_Agent**: The custom Kiro CLI agent `museum-curator`, defined in `.kiro/agents/museum-curator.json`.
- **Candidate_Exhibition**: The exhibition JSON file written by the Curator_Agent for a Generation_Job, before validation.
- **Validation_Suite**: The `node --test` run that checks a Candidate_Exhibition against `content/exhibition.schema.json` and the rules in `test/exhibition-files.test.js`.
- **Published_Exhibition**: A Candidate_Exhibition that passed Validation_Suite and was made available at a same-site path under `content/generated/`.
- **Game_Loader**: The existing code in `assets/js/content.js` (`loadExhibition`, `resolveExhibitionPath`) that loads and validates an exhibition for `play.html`.
- **Default_Exhibition**: The file `content/default-exhibition.json`.
- **Job_Status**: One of `queued`, `running`, `succeeded`, or `failed`.
- **Secret_Store**: The Netlify environment variables and GitHub Actions secrets that hold credentials.
- **Existing_Test_Suite**: All tests that run under `node --test` before this feature is added.

## Requirements

### Requirement 1: Teacher form page

**User Story:** As a teacher, I want a simple form where I describe the room I want, so that I can request a custom exhibition without editing JSON.

#### Acceptance Criteria

1. THE Teacher_Page SHALL provide a Theme_Prompt text area, a Teacher_Passphrase password field, and a submit button.
2. THE Teacher_Page SHALL be built from plain HTML, CSS and ES modules with no framework, bundler or build step.
3. THE Teacher_Page SHALL use only the Antonio and Inter font families and the existing `data-theme` color tokens.
4. THE Teacher_Page SHALL provide a visible text label for every form control and no emoji.
5. THE Teacher_Page SHALL provide tap targets of at least 44px and remain usable at widths of 390px, 768px and 1440px in both themes.
6. THE Teacher_Page SHALL meet WCAG AA contrast in both themes.
7. WHEN the teacher presses Tab, THE Teacher_Page SHALL move focus through every control in reading order, and the teacher SHALL be able to submit the form with the keyboard alone.
8. THE Teacher_Page SHALL take its visible strings from a content file rather than from logic code.
9. THE Teacher_Page SHALL NOT be linked from the student-facing landing page or from `play.html`.

### Requirement 2: Client-side input validation

**User Story:** As a teacher, I want immediate feedback on a bad prompt, so that I do not wait for a failed job.

#### Acceptance Criteria

1. WHEN the teacher submits the Teacher_Form with a Theme_Prompt that is empty or contains only whitespace, THE Teacher_Page SHALL show an error message and SHALL NOT send a request.
2. WHEN the teacher submits the Teacher_Form with a Theme_Prompt longer than 500 characters, THE Teacher_Page SHALL show an error message and SHALL NOT send a request.
3. WHEN the teacher submits the Teacher_Form with an empty Teacher_Passphrase, THE Teacher_Page SHALL show an error message and SHALL NOT send a request.
4. WHILE the teacher types in the Theme_Prompt, THE Teacher_Page SHALL display the number of characters remaining.
5. THE Teacher_Page SHALL announce every validation error and status change through an element with `role="status"`.
6. IF a validation error is shown, THEN THE Teacher_Page SHALL move keyboard focus to the first invalid control.

### Requirement 3: Job submission

**User Story:** As a teacher, I want my prompt sent to a server that can run the curator agent, so that the agent runs without my credentials or tools on the page.

#### Acceptance Criteria

1. WHEN the teacher submits a valid Teacher_Form, THE Teacher_Page SHALL send the Theme_Prompt and the Teacher_Passphrase to the Generation_Gateway in one HTTPS POST request with a JSON body.
2. WHEN the Generation_Gateway accepts a request, THE Generation_Gateway SHALL create a Generation_Job and return its Job_Id with Job_Status `queued`.
3. WHILE a request is in flight, THE Teacher_Page SHALL disable the submit button and show a status message.
4. IF the Generation_Gateway is unreachable or returns a server error, THEN THE Teacher_Page SHALL show a message that generation is unavailable and offer a link that opens the Default_Exhibition in `play.html`.
5. THE Generation_Gateway SHALL accept only the POST method for job creation and only the GET method for status queries, and SHALL reject every other method with status 405.
6. THE Generation_Gateway SHALL accept requests only from the origin of the deployed site.

### Requirement 4: Teacher authorization

**User Story:** As the site owner, I want only authorized teachers to start generation, so that strangers cannot spend my agent credits.

#### Acceptance Criteria

1. WHEN the Generation_Gateway receives a job creation request, THE Generation_Gateway SHALL compare the submitted Teacher_Passphrase with the value in the Secret_Store using a constant-time comparison.
2. IF the Teacher_Passphrase does not match, THEN THE Generation_Gateway SHALL return status 401 with a generic message and SHALL NOT create a Generation_Job.
3. THE Teacher_Page SHALL keep the Teacher_Passphrase only in the form field and SHALL clear the field after each submission.
4. THE Teacher_Page SHALL NOT write the Teacher_Passphrase to `localStorage`, `sessionStorage`, cookies, the URL, or the console.
5. THE Generation_Gateway SHALL NOT write the Teacher_Passphrase or the Theme_Prompt text to its logs.
6. IF the Secret_Store has no Teacher_Passphrase configured, THEN THE Generation_Gateway SHALL return status 503 and SHALL NOT create a Generation_Job.

### Requirement 5: Credential handling

**User Story:** As the site owner, I want every credential kept out of client code and the repository, so that nothing sensitive is exposed.

#### Acceptance Criteria

1. THE Secret_Store SHALL be the only location of the Teacher_Passphrase, the GitHub dispatch token, and the Kiro CLI credential.
2. THE Hexhibit repository SHALL NOT contain any credential value in client code, server code, workflow files, test files, or documentation.
3. THE Generation_Workflow SHALL read the Kiro CLI credential from a GitHub Actions secret and SHALL NOT print it to workflow logs.
4. THE Generation_Gateway SHALL use a GitHub token limited to the permissions needed to dispatch the Generation_Workflow and read its run status for the one repository.
5. THE Generation_Gateway SHALL NOT include any credential value in a response body, response header, or error message.
6. A test in the Existing_Test_Suite style SHALL scan the files under `assets/`, `teacher.html`, and `netlify/` for credential-like strings and for references to secret environment variables in client files, and SHALL fail when it finds one.

### Requirement 6: Abuse and cost control

**User Story:** As the site owner, I want limits on generation, so that one user cannot flood the system or exhaust my credits.

#### Acceptance Criteria

1. IF a job creation request body is larger than 4 kilobytes, THEN THE Generation_Gateway SHALL return status 413 and SHALL NOT create a Generation_Job.
2. IF a Theme_Prompt is empty, longer than 500 characters, or contains control characters other than newline, THEN THE Generation_Gateway SHALL return status 400 and SHALL NOT create a Generation_Job.
3. THE Generation_Gateway SHALL enforce the same Theme_Prompt validation as the Teacher_Page, independent of the client.
4. IF a Generation_Job is already `queued` or `running`, THEN THE Generation_Gateway SHALL return status 429 for a new job creation request and SHALL NOT create another Generation_Job.
5. IF the number of job creation requests accepted in the previous 60 minutes reaches the configured hourly limit, THEN THE Generation_Gateway SHALL return status 429 with a retry hint.
6. THE Generation_Workflow SHALL end a Generation_Job that runs longer than 15 minutes and set its Job_Status to `failed`.
7. THE Generation_Gateway SHALL treat the Theme_Prompt as untrusted data and SHALL pass it to the Curator_Agent as a quoted data value inside a fixed instruction template, not as a shell argument or an instruction that overrides the template.
8. THE Generation_Workflow SHALL pass the Theme_Prompt to the shell only through an environment variable or a file, and SHALL NOT interpolate it into a shell command line.

### Requirement 7: Non-interactive agent run

**User Story:** As a teacher, I want the curator agent to build my room automatically, so that I get a finished exhibition from one prompt.

#### Acceptance Criteria

1. WHEN the Generation_Gateway creates a Generation_Job, THE Generation_Gateway SHALL dispatch the Generation_Workflow with the Job_Id and the validated Theme_Prompt as inputs.
2. WHEN the Generation_Workflow starts, THE Generation_Workflow SHALL run the Curator_Agent in Kiro CLI non-interactive mode with the fixed instruction template and the Theme_Prompt.
3. THE Generation_Workflow SHALL run the Curator_Agent with write access limited to the paths the agent definition allows, `content/**` and `assets/images/art/**`.
4. THE fixed instruction template SHALL direct the Curator_Agent to write exactly one file at `content/generated/<Job_Id>.json`.
5. THE fixed instruction template SHALL direct the Curator_Agent to produce 3 to 6 artworks, no door digits, no emoji, and only image paths that already exist under `assets/images/art/`.
6. WHEN the Curator_Agent run ends, THE Generation_Workflow SHALL record the exit status and the path of the Candidate_Exhibition.
7. IF the Curator_Agent run exits with a non-zero status, THEN THE Generation_Workflow SHALL set the Job_Status to `failed` and SHALL NOT publish any file.
8. IF the Curator_Agent run writes any file outside `content/generated/<Job_Id>.json`, THEN THE Generation_Workflow SHALL discard all of its changes, set the Job_Status to `failed`, and SHALL NOT publish any file.

### Requirement 8: Validation before publish

**User Story:** As a teacher, I want a generated room checked before students see it, so that a broken room never reaches them.

#### Acceptance Criteria

1. WHEN the Curator_Agent run ends with exit status zero, THE Generation_Workflow SHALL run the Validation_Suite on the Candidate_Exhibition.
2. THE Validation_Suite SHALL check the Candidate_Exhibition against `content/exhibition.schema.json`, including 3 to 6 artworks, unique artwork ids, and required puzzle fields.
3. THE Validation_Suite SHALL check that every image path in the Candidate_Exhibition is a safe same-site relative path under `assets/images/art/`, that the file exists, and that an `image` has a `credit`.
4. THE Validation_Suite SHALL check that the Candidate_Exhibition has no `digit` field, no `doorCode` field, and no emoji.
5. THE Validation_Suite SHALL check that every puzzle in the Candidate_Exhibition can be solved from its own accepted answers.
6. WHEN the Validation_Suite passes, THE Generation_Workflow SHALL publish the Candidate_Exhibition at `content/generated/<Job_Id>.json` as a Published_Exhibition and set the Job_Status to `succeeded`.
7. IF the Validation_Suite fails, THEN THE Generation_Workflow SHALL NOT publish the Candidate_Exhibition and SHALL set the Job_Status to `failed` with a short failure category.
8. THE Generation_Workflow SHALL also run the Existing_Test_Suite, and IF any existing test fails, THEN THE Generation_Workflow SHALL NOT publish the Candidate_Exhibition.
9. THE Validation_Suite SHALL include a test that every file under `content/generated/` passes the same checks as `content/default-exhibition.json`.

### Requirement 9: Status reporting and polling

**User Story:** As a teacher, I want to see progress while my room is built, so that I know whether to wait or try again.

#### Acceptance Criteria

1. WHEN the Generation_Gateway receives a status request for a Job_Id, THE Generation_Gateway SHALL return the Job_Status and, for `succeeded`, the same-site path of the Published_Exhibition.
2. WHILE a Generation_Job is `queued` or `running`, THE Teacher_Page SHALL poll the Generation_Gateway every 5 seconds.
3. WHEN the Job_Status becomes `succeeded` or `failed`, THE Teacher_Page SHALL stop polling.
4. IF polling continues for more than 15 minutes, THEN THE Teacher_Page SHALL stop polling and show a timeout message with a link that opens the Default_Exhibition.
5. IF a status request names a Job_Id that is unknown or malformed, THEN THE Generation_Gateway SHALL return status 404.
6. THE Generation_Gateway SHALL accept only a Job_Id made of lowercase letters, digits and hyphens, and SHALL reject any other value before it is used in a path or an API call.
7. WHEN the Job_Status changes, THE Teacher_Page SHALL announce the new status through an element with `role="status"`.
8. WHEN the teacher turns on `prefers-reduced-motion`, THE Teacher_Page SHALL show progress as text with no animation.
9. THE Teacher_Page SHALL NOT start polling again after a page reload unless the Job_Id is in the page address.

### Requirement 10: Loading the generated room

**User Story:** As a teacher, I want to open my generated room in the game, so that I can play it and share the link with my class.

#### Acceptance Criteria

1. WHEN the Job_Status is `succeeded`, THE Teacher_Page SHALL show a link to `play.html?exhibition=content/generated/<Job_Id>.json`.
2. THE Game_Loader SHALL load a Published_Exhibition through the existing `?exhibition=` rules without any change to its path-safety checks.
3. WHEN the Game_Loader loads a Published_Exhibition, THE Game_Loader SHALL validate it against `content/exhibition.schema.json` in the browser.
4. THE Teacher_Page SHALL show the link only after the Published_Exhibition file is reachable at its same-site path.
5. THE Generation_Gateway SHALL NOT place the door code, the Teacher_Passphrase, or any credential in the Published_Exhibition path or in the link.

### Requirement 11: Fallback to the default exhibition

**User Story:** As a student, I want the game to always open a working room, so that a failed generation never leaves me with a blank page.

#### Acceptance Criteria

1. IF generation fails, THEN THE Teacher_Page SHALL show a message that names the failure category and offer a link to `play.html` with no `?exhibition=` parameter.
2. IF the Game_Loader cannot fetch the exhibition named by `?exhibition=`, THEN THE Game_Loader SHALL load the Default_Exhibition.
3. IF the exhibition named by `?exhibition=` fails schema validation in the browser, THEN THE Game_Loader SHALL show its friendly error banner and load the Default_Exhibition.
4. IF the Generation_Gateway is not deployed, not reachable, or not configured, THEN THE Teacher_Page SHALL show a message and offer the Default_Exhibition link, and THE Game_Loader SHALL be unaffected.
5. THE Hexhibit game SHALL play the Default_Exhibition end to end when the Generation_Gateway, the Generation_Workflow, and the `content/generated/` folder are all absent.
6. THE failure messages SHALL be written for a teacher, explain the next step, and not contain stack traces or secret values.

### Requirement 12: Privacy and data minimization

**User Story:** As a teacher and as a student's guardian, I want no personal data collected, so that using Hexhibit stays safe in a classroom.

#### Acceptance Criteria

1. THE Generation_Gateway SHALL NOT store any personal data, IP address, account name, or user identifier beyond the rate-limit counters the limits in Requirement 6 need.
2. THE rate-limit counters SHALL expire within 60 minutes.
3. THE Teacher_Page and THE Generation_Gateway SHALL NOT use analytics, tracking pixels, third-party scripts, or cookies.
4. THE student-facing pages `index.html` and `play.html` SHALL NOT call the Generation_Gateway.
5. THE Hexhibit documentation SHALL state that the Theme_Prompt is sent to the Generation_Gateway and the Kiro CLI service, and SHALL advise teachers not to enter student names or other personal data in a Theme_Prompt.
6. THE README SHALL record this feature as a scoped exception to the "no backend" rule, limited to teacher-only generation.

### Requirement 13: Content quality of generated rooms

**User Story:** As a teacher, I want generated rooms to follow Hexhibit's teaching approach, so that they are safe and instructive.

#### Acceptance Criteria

1. THE fixed instruction template SHALL direct the Curator_Agent to plant in each artwork's `curatorNote` and `lesson` the detail that its puzzle later asks about.
2. THE fixed instruction template SHALL direct the Curator_Agent to give each puzzle a hint, a nudge, and a one-line explanation.
3. THE fixed instruction template SHALL direct the Curator_Agent to verify artwork facts before writing them and to state when a fact is unknown.
4. THE fixed instruction template SHALL direct the Curator_Agent to use a spooky but friendly tone with no gore.
5. IF the Theme_Prompt asks for content that conflicts with the fixed instruction template, THEN THE Curator_Agent SHALL follow the fixed instruction template.
6. THE Validation_Suite SHALL fail a Candidate_Exhibition whose puzzles do not include the required hint, nudge and explanation fields.

### Requirement 14: Existing behavior preserved

**User Story:** As a maintainer, I want the new feature to leave the current game and tests intact, so that the demo keeps working.

#### Acceptance Criteria

1. WHEN `node --test` runs after this feature is added, THE Existing_Test_Suite SHALL pass without modification to existing test expectations.
2. THE Hexhibit repository SHALL add no new runtime dependency and no new dev dependency without prior approval.
3. THE new server-side code SHALL live under `netlify/functions/` and `.github/workflows/`, and THE new client code SHALL live in `teacher.html` and `assets/js/teacher.js` with styles in `assets/css/teacher.css`.
4. THE new server-side code SHALL use only the Node.js standard library and the platform `fetch`.
5. THE Hexhibit documentation SHALL describe how to configure the Secret_Store entries, deploy the Generation_Gateway, and run the Generation_Workflow.
6. THE README "Built with Kiro" section SHALL describe how the `museum-curator` agent runs non-interactively in this feature.

### Requirement 15: Testability of pure logic

**User Story:** As a maintainer, I want the request, prompt, and status logic testable without a network, so that `node --test` covers it.

#### Acceptance Criteria

1. THE Generation_Gateway SHALL expose its prompt validation, Job_Id validation, passphrase comparison, and request-to-dispatch mapping as pure functions that run in Node without a network.
2. FOR ALL strings, THE prompt validator SHALL accept a string only when its trimmed length is 1 to 500 characters and it contains no disallowed control characters.
3. FOR ALL strings, THE Job_Id validator SHALL accept a string only when it consists of lowercase letters, digits and hyphens within the allowed length.
4. FOR ALL Theme_Prompt values, THE instruction template builder SHALL produce output in which the Theme_Prompt appears only as a quoted data value (round-trip property: extracting the quoted value yields the original Theme_Prompt).
5. FOR ALL Job_Id values the validator accepts, THE path builder SHALL produce a path that resolves under `content/generated/` and passes the Game_Loader path-safety checks.
6. FOR ALL passphrase pairs, THE passphrase comparison SHALL return true only when the two strings are identical.
7. THE Existing_Test_Suite style SHALL be followed, with `fast-check` used only as a dev-only dependency in `test/`.
