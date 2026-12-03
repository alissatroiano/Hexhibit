# Implementation Plan

- [-] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Repository suite blocks room publishing
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: The bug is deterministic, so scope the property to the concrete failing cases below
  - Add a fast-check property in `test/` over non-empty subsets of `content/catalog/collection.json` entries: every referenced `image` and `hauntedImage` path exists under `assets/images/art/`
  - Assert that `checkExhibition` returns no problems for every file in `content/generated/`
  - Run the existing failing checks on UNFIXED code: `teacher-collection.test.js` ("every image and hauntedImage exists on disk", "every day image on disk appears exactly once"), `generated-exhibitions.test.js`, and the flashlight property "beamLight and parseBeamCoord are total over arbitrary input" in `test/properties.test.js`
  - Run `node --test` on UNFIXED code
  - **EXPECTED OUTCOME**: Tests FAIL (this is correct - it proves the bug exists)
  - Document counterexamples: `missing assets/images/art/juanlegua-day.jpg` (and `monalisa`, `portraitofgirl`, `portraitofpostman`, `starrynight`, `vangoghselfportrait`), `content/generated/mx512cyu-1lroi6zcgpc50.json` referencing missing images, and `[{"toString":""},1]` throwing `TypeError: Cannot convert object to primitive value` at `test/properties.test.js` line 444
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [~] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Behavior outside the bug condition is unchanged
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code: `failureCategoryFor("timed_out")` returns `timed-out`, `failureCategoryFor("cancelled")` returns `cancelled`, and every other conclusion returns one of the three known categories
  - Observe on UNFIXED code: `mapRunToJobStatus` output and messages for timed-out and cancelled runs
  - Observe on UNFIXED code: catalog entries whose images exist (`moonrise`, `approaching-storm`, `the-bedroom`, `apples` and the rest) have an existing image, a credit and a valid shape, and `default-exhibition.json` passes `checkExhibition` and the schema
  - Write property-based tests (fast-check) capturing these patterns: for all run conclusions the category is one of the three known values and the timeout and cancel mappings are fixed; for all catalog entries with an existing image the entry stays valid
  - Confirm the existing hygiene, secret-scan, agent-file and workflow-safety tests pass, which covers the `env:` rule, `--trust-tools=fs_read,fs_write`, the `content/generated/**` write boundary and the publish target handling
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms baseline behavior to preserve)
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [ ] 3. Fix for Teacher's Studio room generation failure

  - [~] 3.1 Remove stale catalog entries
    - In `content/catalog/collection.json`, delete the six entries whose day image is missing: `juanlegua`, `monalisa`, `portraitofgirl`, `portraitofpostman`, `starrynight`, `vangoghselfportrait`
    - Keep every entry whose image exists
    - Do not restore the deleted images (removed for sourcing reasons in commit 030f611)
    - _Bug_Condition: isBugCondition(input) where hasMissingImageFile(input.selectedArtworks)_
    - _Expected_Behavior: every catalog image exists on disk and every day image on disk is listed exactly once_
    - _Preservation: catalog works whose images exist load and validate as before_
    - _Requirements: 1.3, 1.4, 2.3, 2.4, 3.5_

  - [~] 3.2 Repair or remove stale published exhibitions
    - Run `checkExhibition` on every file in `content/generated/` and list the files with problems (including `mx512cyu-1lroi6zcgpc50.json`)
    - Tell the user the list of job ids before deleting, because deleting a file removes its public room link
    - Delete each failing file (regenerating is cleaner than a hand edit) and leave passing files untouched
    - List the deleted job ids in the commit message
    - _Bug_Condition: isBugCondition(input) where hasMissingImageFile(publishedGeneratedExhibitions())_
    - _Expected_Behavior: every file in `content/generated/` passes the shared exhibition checks_
    - _Preservation: files that only reference existing images stay untouched_
    - _Requirements: 1.5, 2.5_

  - [~] 3.3 Make the flashlight property message safe
    - In `test/properties.test.js` (line 444), replace `String(v)` with a helper that cannot throw, for example `safeString(v)` using try/catch or `Object.prototype.toString.call(v)`
    - Keep the assertion itself
    - Re-run the property; if it still fails, fix `parseBeamCoord` in `assets/js/flashlight.js` to return a finite number for non-string input and leave string behavior unchanged
    - _Bug_Condition: isBugCondition(input) where repoTestSuiteFails() because the assertion message throws_
    - _Expected_Behavior: the totality property passes for `{ toString: "" }` and all arbitrary input_
    - _Preservation: flashlight behavior is not changed, only the test message_
    - _Requirements: 1.2, 2.2, 3.6_

  - [~] 3.4 Change the generation-failed advice
    - In `content/ui/teacher-ui.json`, change `generationFailed` so it does not blame the theme alone, for example "The room could not be created. Please try again, or open the default room."
    - Update the fallback copy in `assets/js/teacher.js` (around line 191) to match
    - Show the "Open the default room" button for this category as for timeouts, if the existing code does not already do so
    - Leave category names, `netlify/functions/lib/status.js` and the status API unchanged
    - Add a unit test that `generationFailed` does not contain "reword" and matches in both places
    - _Bug_Condition: isBugCondition(input) where the run fails for a reason other than timeout or cancellation_
    - _Expected_Behavior: advice that does not blame the theme alone, with a path to the default room_
    - _Preservation: timeout and cancelled messages and the "Open the default room" button are unchanged; workflow, `.github/scripts/*` and agent definition are not touched_
    - _Requirements: 1.1, 1.6, 2.1, 2.6, 3.1, 3.2, 3.3, 3.4_

  - [~] 3.5 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Room generation succeeds and the suite is green
    - **IMPORTANT**: Re-run the SAME tests from task 1 - do NOT write new tests
    - The tests from task 1 encode the expected behavior
    - Run `node --test`
    - **EXPECTED OUTCOME**: Tests PASS (confirms bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [~] 3.6 Verify preservation tests still pass
    - **Property 2: Preservation** - Behavior outside the bug condition is unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run the preservation property tests from task 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Confirm all tests still pass after the fix
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [~] 4. Checkpoint - Ensure all tests pass
  - Run the full `node --test` and expect zero failures
  - Verify in a browser at 390px, 768px and 1440px: a forced failure in the Teacher's Studio shows the new advice with the "Open the default room" button, and the catalog no longer offers the removed works
  - Dispatch `generate-room` with a theme and kept works, check the Actions log reaches "Publish exhibition" and commits only `content/generated/<job_id>.json`; this confirms or refutes the unconfirmed root cause 5 in the design
  - Ensure all tests pass, ask the user if questions arise.
