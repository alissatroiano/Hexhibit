# Teacher Studio Room Generation Failure Bugfix Design

## Overview

Every Teacher's Studio request ends with "The room could not be created." The `generate-room` workflow runs `node --test` before it publishes, and that suite fails on the current checkout, so no room is ever published. `netlify/functions/lib/status.js` maps any run conclusion other than `timed_out` or `cancelled` to `generation-failed`, and the UI then tells the teacher to reword the theme.

Three independent defects make the suite fail (confirmed by running `node --test` locally):

1. `content/catalog/collection.json` lists six day images that are not on disk: `juanlegua`, `monalisa`, `portraitofgirl`, `portraitofpostman`, `starrynight`, `vangoghselfportrait` (`assets/images/art/*-day.jpg`). Commit 030f611 ("remove artwork downloaded from Canva") deleted those files on purpose, so the catalog entries are stale. Restoring the files is not an option, because they were removed for sourcing reasons and Hexhibit only ships credited public-domain day images.
2. Published files in `content/generated/` reference those removed images, so `test/generated-exhibitions.test.js` fails. Files that reference them include `mx512cyu-1lroi6zcgpc50.json` and others in the same folder.
3. The property test "beamLight and parseBeamCoord are total over arbitrary input" (`test/properties.test.js`, line 440) fails on the counterexample `[{"toString":""},1]`. The failure is a `TypeError: Cannot convert object to primitive value` thrown by `String(v)` in the assertion message at line 444. This is a defect in the test's message, not in `parseBeamCoord`.

Fix approach: remove the stale catalog entries, repair or remove the stale published files, make the test message safe for arbitrary values, and change the failure advice so it no longer blames the theme alone. The workflow, agent definition, `check-diff.mjs` and publish logic are not changed.

## Glossary

- **Bug_Condition (C)**: A room request whose workflow run fails because the repository test suite fails or because a selected or published artwork has a missing image file.
- **Property (P)**: The run succeeds, the exhibition is published, and `node --test` passes on the repository.
- **Preservation**: Behavior outside the bug condition that must not change: timeout and cancel messages, validation errors, workflow safety rules, publish target handling, the default exhibition and the game itself.
- **Generation_Workflow**: `.github/workflows/generate-room.yml`. Its "Run tests" step runs `node --test` before "Publish exhibition".
- **Catalog**: `content/catalog/collection.json`, the list of works a teacher can select.
- **failureCategoryFor**: The function in `netlify/functions/lib/status.js` that returns `timed-out`, `cancelled` or `generation-failed`.
- **parseBeamCoord**: The flashlight helper that converts a coordinate (number, `px` string or `%` string) to a finite number. `test/properties.test.js` checks it with arbitrary input.
- **Stale entry**: A catalog entry or published exhibition that points to an image file that no longer exists.

## Bug Details

### Bug Condition

The bug manifests when a room is requested and the run reaches "Run tests". The run fails because the suite has failing tests (missing catalog images, stale published exhibitions, and the flashlight property test whose message throws). A request whose selection includes a missing-image work also fails the shared exhibition checks.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type RoomRequest (selected artworks, theme prompt, passphrase)
  OUTPUT: boolean

  RETURN workflowRunConclusion(X) = "failure"
         AND (repoTestSuiteFails()
              OR hasMissingImageFile(X.selectedArtworks)
              OR hasMissingImageFile(publishedGeneratedExhibitions()))
END FUNCTION
```

### Examples

- Any teacher request with any theme: "Run tests" fails, nothing is published, the UI shows "The room could not be built from that theme. Try rewording the theme and create the room again." Expected: a link to the generated room.
- Selecting `monalisa`: the generated exhibition references `assets/images/art/monalisa-day.jpg`, which is absent. Expected: the work is not offered, or its image exists.
- `node --test` on an unmodified checkout: fails in `generated-exhibitions.test.js`, two checks in `teacher-collection.test.js` ("every image and hauntedImage exists on disk", "every day image on disk appears exactly once") and the flashlight property test. Expected: all pass.
- Edge case: a run that times out is not in the bug condition. It continues to show "took too long" with the "Open the default room" button.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Timeout and cancelled runs show their existing messages and the "Open the default room" button.
- A wrong passphrase, empty prompt or validation rejection shows the matching error and starts no workflow.
- The theme prompt and job id reach scripts only through `env:`, the agent runs with `--trust-tools=fs_read,fs_write`, and writes are restricted to `content/generated/**` by the agent definition and `check-diff.mjs`.
- Publishing honours `PUBLISH_TARGET_MODE` and `PUBLISH_TARGET_BRANCH` and commits only `content/generated/<job_id>.json`.
- The default exhibition and catalog works whose images exist (`moonrise`, `approaching-storm`, `the-bedroom`, `apples` and the rest) load and validate as before.
- Daylight Mode, After-Hours Mode, the flashlight and the door code behave as before. The flashlight behavior is not touched, only the test's failure message.

**Scope:**
All inputs outside the bug condition are unaffected. That includes timeouts, cancellations, validation failures and any request for an artwork whose image exists, once the suite is green.

## Hypothesized Root Cause

1. **Stale catalog after an asset removal (confirmed)**: Commit 030f611 deleted the six `*-day.jpg` files, but `collection.json` still lists them. `teacher-collection.test.js` checks that each listed image exists and that each day image on disk is listed exactly once.
2. **Stale published exhibitions (confirmed)**: Rooms generated while those works were offered were committed to `content/generated/`, and now reference missing files. `generated-exhibitions.test.js` runs `checkExhibition` on every file there, so each later run inherits the failure.
3. **Test message that throws (confirmed)**: `String(v)` in the `parseBeamCoord` property throws for objects with a non-callable `toString`. fast-check generates such objects, so the property fails regardless of `parseBeamCoord`'s behavior. If `parseBeamCoord` also returns a non-number for that input, the assertions before the message would fail first, so this must be checked after the message is fixed.
4. **Misleading failure advice (confirmed)**: `failureCategoryFor` has no category for a failing check, so all non-timeout failures use the theme advice in `content/ui/teacher-ui.json` (`generationFailed`). Fallback copy also exists in `assets/js/teacher.js` (line 191).
5. **Unconfirmed**: The Actions logs were not available. A different step (for example the Kiro CLI or a missing `KIRO_API_KEY`) may also fail. The fix removes the confirmed blocker, and verification after the fix must check the run log.

## Correctness Properties

Property 1: Bug Condition - Room generation succeeds and the suite is green

_For any_ room request where the bug condition holds (isBugCondition returns true), the fixed pipeline SHALL pass `node --test` on the repository, publish the exhibition, report the job as succeeded, and produce an exhibition whose image files all exist and that passes the shared exhibition checks.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**

Property 2: Preservation - Behavior outside the bug condition is unchanged

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed pipeline SHALL produce the same result as the original, preserving timeout and cancel messages, validation errors, workflow safety rules, publish target handling, the default exhibition and the game's behavior.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct:

**File**: `content/catalog/collection.json`

1. **Remove stale entries**: Delete the six entries whose day image is missing. Keep every entry whose image exists. This makes both `teacher-collection.test.js` image checks pass and stops teachers from selecting works that cannot render. Do not restore the deleted images (see Overview). If the author later adds credited public-domain replacements under `assets/images/art/`, the entries can be re-added with their files.

**File**: `content/generated/*.json`

2. **Repair or remove stale published files**: For each file whose `checkExhibition` result is not empty, delete it. Regenerating is the cleaner repair than editing, because a hand edit would break the link between selected works, plaque text and puzzles. A file that only references works whose images exist stays untouched. Deleting a published file removes its public room link, so list the deleted job ids in the commit message and tell the user before deleting.

**File**: `test/properties.test.js`

3. **Safe assertion message** (line 444): Replace `String(v)` with a helper that cannot throw, for example `safeString(v)` using try/catch or `Object.prototype.toString.call(v)`. Keep the assertion itself. Then re-run the property. If it still fails, the cause is in `parseBeamCoord` (`assets/js/flashlight.js`), and the fix there must return a finite number for non-string inputs while leaving the existing behavior for strings.

**File**: `content/ui/teacher-ui.json` and `assets/js/teacher.js`

4. **Failure advice**: Change `generationFailed` so it does not blame the theme alone, for example "The room could not be created. Please try again, or open the default room." Update the fallback copy in `assets/js/teacher.js` to match. Show the "Open the default room" button for this category as it is shown for timeouts, if the existing code does not already do so. Category names and the status API are unchanged.

**Not changed**: `.github/workflows/generate-room.yml`, `.github/scripts/*`, `netlify/functions/lib/status.js` and the agent definition. The "Run tests" step stays, because it is the guard that keeps invalid rooms from being published.

## Testing Strategy

### Validation Approach

First show the failures on the unfixed code, then confirm that the fix removes them and that nothing else changes. The suite is the oracle: `node --test` must go from failing to passing, and the previously passing tests must still pass.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples before the fix and confirm or refute the root causes.

**Test Plan**: Run `node --test` on the unfixed checkout and record the failing tests. Already done for this design: four tests fail.

**Test Cases**:
1. **Catalog images exist**: `teacher-collection.test.js` "every image and hauntedImage exists on disk" fails with `missing assets/images/art/juanlegua-day.jpg` (fails on unfixed code).
2. **Day images listed once**: "every day image on disk appears exactly once" fails with `listed but not a day image on disk` (fails on unfixed code).
3. **Generated exhibitions**: `generated-exhibitions.test.js` fails because published files reference missing images (fails on unfixed code).
4. **Flashlight property**: "beamLight and parseBeamCoord are total over arbitrary input" fails with counterexample `[{"toString":""},1]` and `TypeError: Cannot convert object to primitive value` at line 444 (fails on unfixed code).

**Expected Counterexamples**:
- Missing file paths from the catalog and from published exhibitions.
- A throw inside the assertion message, not a wrong `parseBeamCoord` result. This is to be confirmed after the message is made safe.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed pipeline behaves as expected.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := generateRoom'(input)
  ASSERT result.status = "succeeded" AND exhibitionPublished(result)
         AND repoTestSuitePasses()
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the result is unchanged.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT generateRoom(input) = generateRoom'(input)
END FOR
```

**Testing Approach**: Property-based testing fits the status mapping and the catalog, because both have large input spaces and the existing suite already uses `fast-check`.

**Test Plan**: Capture the current `failureCategoryFor`, `mapRunToJobStatus` and catalog behavior first, then keep the existing properties as the regression net.

**Test Cases**:
1. **Timeout and cancel mapping**: `timed_out` and `cancelled` still map to `timed-out` and `cancelled` with their messages.
2. **Remaining catalog works**: Every kept catalog entry still has an existing image, a credit and a valid schema shape.
3. **Default exhibition**: `default-exhibition.json` still passes the shared checks and the schema.
4. **Workflow safety**: Existing hygiene, secret-scan and agent-file tests still pass, which covers the `env:` rule, the trusted tools and the write boundary.

### Unit Tests

- Every catalog image exists on disk, and every day image on disk is listed exactly once.
- `checkExhibition` returns no problems for every file in `content/generated/`.
- The `parseBeamCoord` property runs with the safe message helper and passes for `{ toString: "" }`.
- `generationFailed` copy does not contain "reword" and appears in both `teacher-ui.json` and the fallback in `teacher.js`.

### Property-Based Tests

- Keep the existing `failureCategoryFor` property: any conclusion yields one of the three known categories.
- Add a property over catalog subsets: for any non-empty selection of catalog entries, every referenced image path exists on disk.
- Keep the `beamLight` and `parseBeamCoord` totality properties over arbitrary input.

### Integration Tests

- Run the full `node --test` on the fixed checkout and expect zero failures. This is the step the workflow runs before publishing.
- Dispatch `generate-room` with a theme and a selection of kept works, and confirm the run reaches "Publish exhibition" and commits only `content/generated/<job_id>.json`. This also confirms or refutes the unconfirmed root cause 5 from the Actions log.
- In the Teacher's Studio, confirm a successful request shows the room link, and a forced failure shows the new advice with the "Open the default room" button, at 390px, 768px and 1440px widths.
