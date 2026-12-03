# Bugfix Requirements Document

## Introduction

In the Teacher's Studio, creating a room always ends with "The room could not be created." followed by "The room could not be built from that theme. Try rewording the theme and create the room again." The failure happens whatever theme wording or artwork selection the teacher uses.

That message is the generic `generation-failed` category. The status function assigns it to any GitHub Actions run whose conclusion is not `timed_out` or `cancelled`. So the cause is a failing step in the `generate-room` workflow, not the theme.

Investigation of the repository found these facts:

- The workflow runs `node --test` after the agent writes the exhibition and before it publishes. Any failing test fails the run, and nothing is published.
- On the current checkout, `node --test` fails. The failing checks include `test/generated-exhibitions.test.js`, the two image checks in `test/teacher-collection.test.js`, and a flashlight property test.
- Six entries in `content/catalog/collection.json` point at day images that no longer exist on disk: `juanlegua`, `monalisa`, `portraitofgirl`, `portraitofpostman`, `starrynight` and `vangoghselfportrait` (all `assets/images/art/*-day.jpg`). Commit 9e4f43b replaced those files, and commit 66902b2 added new catalog entries and image files without repairing them.
- The already published `content/generated/mx512cyu-1lroi6zcgpc50.json` references four of those missing images, so `test/generated-exhibitions.test.js` fails on it.
- A room generated from any selection that includes a missing-image work also fails the shared exhibition checks.

The Actions run logs were not available, so the exact failing step of the latest run is not confirmed. The failing test suite is the confirmed defect that stops publishing.

Bug condition, using F as the current generation pipeline and F' as the fixed one:

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type RoomRequest (selected artworks, theme prompt, passphrase)
  OUTPUT: boolean

  RETURN workflowRunConclusion(X) = "failure"
         AND (repoTestSuiteFails() OR hasMissingImageFile(X.selectedArtworks)
              OR hasMissingImageFile(publishedGeneratedExhibitions()))
END FUNCTION
```

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result ← generateRoom'(X)
  ASSERT result.status = "succeeded" AND exhibitionPublished(result)
         AND repoTestSuitePasses()
END FOR
```

```pascal
// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT generateRoom(X) = generateRoom'(X)
END FOR
```

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a teacher submits a valid selection, theme and passphrase in the Teacher's Studio THEN the system ends with "The room could not be created." and the "generation-failed" message, whatever the wording, and publishes no room

1.2 WHEN the `generate-room` workflow reaches its "Run tests" step THEN the system fails the run because `node --test` has failing tests, so the exhibition is never published

1.3 WHEN `content/catalog/collection.json` lists an artwork whose day image file is missing from `assets/images/art/` (`juanlegua`, `monalisa`, `portraitofgirl`, `portraitofpostman`, `starrynight`, `vangoghselfportrait`) THEN the system fails the catalog image checks in `test/teacher-collection.test.js`

1.4 WHEN a teacher selects any of those artworks THEN the generated exhibition references a missing image file and fails the shared exhibition checks, so the run fails

1.5 WHEN the published `content/generated/mx512cyu-1lroi6zcgpc50.json` is checked THEN the system fails `test/generated-exhibitions.test.js` because it references missing image files, and every later run that executes the full suite inherits that failure

1.6 WHEN the run fails for any reason other than timeout or cancellation THEN the system shows the same "Try rewording the theme" advice, which sends the teacher in the wrong direction when the cause is not the theme

### Expected Behavior (Correct)

2.1 WHEN a teacher submits a valid selection, theme and passphrase in the Teacher's Studio THEN the system SHALL build the room, publish it and show the link to the generated room

2.2 WHEN the `generate-room` workflow reaches its "Run tests" step on an unmodified repository THEN the system SHALL pass `node --test` so the publish step runs

2.3 WHEN `content/catalog/collection.json` lists an artwork THEN the system SHALL have that artwork's day image on disk, either by restoring the file or by pointing the entry at an existing image, and the catalog image checks SHALL pass

2.4 WHEN a teacher selects any artwork in the catalog THEN the system SHALL produce an exhibition whose image files all exist and that passes the shared exhibition checks

2.5 WHEN the published files in `content/generated/` are checked THEN the system SHALL have each of them pass the shared checks, either because the missing images are restored or because the stale file is repaired or removed, and `test/generated-exhibitions.test.js` SHALL pass

2.6 WHEN the run fails for a reason other than timeout or cancellation THEN the system SHALL show advice that does not blame the theme alone, such as telling the teacher to try again and then open the default room

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a run times out or is cancelled THEN the system SHALL CONTINUE TO show the "took too long" or "request was cancelled" messages with the "Open the default room" button

3.2 WHEN the passphrase is wrong, the prompt is empty, or the request is rejected by validation THEN the system SHALL CONTINUE TO show the matching error and start no workflow

3.3 WHEN the workflow runs THEN the system SHALL CONTINUE TO pass the theme prompt and job id to scripts only through `env:`, run the agent with `--trust-tools=fs_read,fs_write`, and restrict writes to `content/generated/**` through the agent definition and `check-diff.mjs`

3.4 WHEN the workflow publishes a room THEN the system SHALL CONTINUE TO honour `PUBLISH_TARGET_MODE` and `PUBLISH_TARGET_BRANCH` and commit only `content/generated/<job_id>.json`

3.5 WHEN the default exhibition and the other artworks whose image files exist (for example `moonrise`, `approaching-storm`, `the-bedroom`, `apples`) are loaded THEN the system SHALL CONTINUE TO render them and validate them against `content/exhibition.schema.json`

3.6 WHEN the player uses Daylight Mode, After-Hours Mode, the flashlight and the door code THEN the system SHALL CONTINUE TO behave as before, and the existing passing tests SHALL CONTINUE TO pass
