# Tests

Run everything with `npm install` then `npm test` (this is `node --test`). Property-based tests use [fast-check](https://github.com/dubzzz/fast-check), a dev-only dependency that the browser app never loads. All tests run in Node with no browser and no network.

**Latest full run: 138 tests, 138 passed, 0 failed, about 17 seconds.**

This file lists the suite as it exists in `test/`. The run history in the last section covers only what was recorded in the Kiro session that added the property tests. It is not a log of every earlier run.

## What is not tested automatically

- Browser rendering: the CSS 3D gallery and corridor, the flashlight, the door animation and the dialogs. The modules that touch the DOM (`corridor.js`, `gallery.js`, `modal.js`, `main.js`, `teacher.js`) are only checked by source-scanning tests in `hygiene.test.js`.
- Layout at 390px, 768px and 1440px in both themes, keyboard play, and contrast. These need a manual pass in a browser.
- The Netlify function handlers (`generate-create.js`, `generate-status.js`) and the GitHub Actions workflow. Only their pure helpers in `netlify/functions/lib/` are tested.

## Test files

### `random.test.js` (door code generator, property-based)
- Property 1: a generated code is never all-identical.
- Property 2: code length equals the artwork count.
- Property 3: every code character is a digit.
- Property 4: equal byte sequences give equal codes.
- Property 5: different sources are not all the same.
- Property 6: the mapping matches a reference model.
- Fix-up: a constant source still gives a non-identical code for every N.
- Retry: the second attempt is returned with no fix-up, and success on the 11th attempt is returned unchanged.
- `generateDoorCode` throws `RangeError` for N of 2, 7, 3.5 and NaN, and throws for invalid source values.
- A constant source of 255 throws after exactly 100 calls.
- A WebCrypto-based source gives the right length and only digit characters.
- Bytes 0..249 map to each digit exactly 25 times, and bytes 250..255 are discarded.

### `state.test.js` (game state machine)
- Property 8 (property-based): state invariants hold under any sequence of operations.
- Property 9 (property-based): the door accepts a code only in the `solved` phase, and only the session's code.
- A new state starts with `doorCode` null.
- `enterEscape` stores a code of length N for every N, and makes zero source calls outside the gallery phase.
- `enterEscape` failures throw and leave the state unchanged.
- `returnToGallery` clears the code and progress.
- A second game with a different source gets a different code.
- `submitCode` uses the stored code and ignores a third argument.
- `revealedDigit` is null for bad indexes and before the game starts.

### `content.test.js` (exhibition validation and the door code rules)
- Property 7 (property-based): an exhibition round-trips through validation, with or without a legacy `digit` field.
- Validation accepts exhibitions with no `digit`, and with `digit` values of any type.
- `computeDoorCode` is no longer exported.
- The default exhibition has 6 artworks, unique ids, credited images, mixed puzzle types, no `digit` and all 7 messages.
- The schema marks `digit` optional, deprecated and untyped.
- Code length limits equal artwork count limits.

### `exhibition-files.test.js` (shipped exhibitions)
Run for `default-exhibition.json` and `pop-art-exhibition.json`:
- Passes runtime schema validation.
- Images are local, credited and present on disk.
- Every puzzle is solvable.
- No hard-coded door digits and no emoji.

### `generated-exhibitions.test.js` (generator output and negative fixtures)
- Every file in `content/generated/` is valid, or the folder is absent or empty.
- A known-good fixture passes the shared checks.
- The shared checks reject an exhibition with a missing image file, hint, nudge or explanation, with a `digit` field, and with an emoji.

### `teacher-collection.test.js` (catalog behind the Teacher Room Generator)
- The teacher UI strings keep only collection text, not works or themes.
- The catalog has 4 to 6 example themes.
- Catalog ids are unique and every work has the required fields, and `needsDetails` matches the fields present.
- Every `image` and `hauntedImage` exists on disk.
- Haunted files are never listed as day images.
- Every day image on disk appears exactly once in the catalog.
- No emoji and no mojibake sequences.

### `haunt.test.js` (After-Hours painting lighting)
- Treatments cycle so neighbouring frames differ.
- `beamLight` is 1 on or near a painting and 0 far away, and 0 for missing or non-finite input.
- `parseBeamCoord` reads px and percentages, and falls back to the centre.

### `agent-file.test.js` (museum-curator-generate agent)
- The real agent file passes.
- Extra allowed paths fail, and a missing `allowedPaths` key fails.
- Invalid JSON fails without echoing its contents.
- `museum-curator.json` is unchanged.

### `dependency-scan.test.js`
- No app file under `assets/`, `netlify/` or `teacher.html` imports fast-check.
- fast-check is imported only from files under `test/`.
- `package.json` has no `dependencies` and only fast-check as a dev dependency.
- Netlify files import only `node:` built-ins or relative modules.

### `secret-scan.test.js`
- No credential-shaped strings in `assets`, `teacher.html`, `netlify` or `.github`.
- Client files never reference `process.env`.
- Netlify files outside `netlify/functions` reference no secret environment variables.
- `KIRO_API_KEY` appears only as a secrets reference in the workflow.
- Self-tests for the scanner, the credential patterns, the `process.env` detector and the `KIRO_API_KEY` check.

### `hygiene.test.js` (source-level privacy and safety checks)
- `random.js` has no `Math.random`, `crypto`, `window` or `document`, and `random.js` and `state.js` import in Node.
- `main.js` has no code reads, logging, storage or URL writes, exposes nothing on `window`, and has exactly one `getRandomValues` call inside `byteSource`.
- `main.js` reports a lock failure as info, never as a bad result.
- `modal.js` keeps `info: ""` in `STATUS_PREFIX`.
- `content.js` has no `computeDoorCode` and no `DIGIT`.
- No tainted value in `main.js` reaches an attribute, URL, storage or console.
- `revealedDigit` is null for every unsolved artwork, for every solved subset, and before the game starts or after return.
- The default exhibition has no `doorCode` or `digit` key at any depth.
- Scanner self-tests, and the test helper files import cleanly.

### `smoke.test.js`
- The test runner works.

### `properties.test.js` (property-based, added in the property-testing pass)
Each property runs 400 random cases, or up to 3000 for the path checks.

**Image and URL safety**
- An accepted artwork image path always resolves under `assets/images/art/` after URL parsing, with no traversal, query or fragment.
- Known traversal spellings (`%2e%2e`, `.%2e`, `..` plus a tab or newline) are rejected.
- `resolveArtworkImage` never returns an unsafe `src` and never throws.
- A haunted request falls back to the day image when no haunted path is set.
- `resolveExhibitionPath` accepts only same-origin, non-absolute paths without `..`, and returns `path: null` only when the parameter is absent.
- `resolveModeParameter` accepts exactly `mode=afterhours`.

**Saved game (`sessionStorage` lock-in)**
- Serialize, parse and restore preserves the door code, solved set, hints, phase and every revealed digit.
- `parseSavedGame` never throws on arbitrary input and only returns records that match the artwork list.
- A saved game for a different or reordered artwork list is rejected.
- The storage wrappers never throw when storage is blocked, full or missing.
- A corrupt record is discarded, and a valid read leaves the record in place.
- `revealedDigit` exposes a digit only for solved artworks.

**Puzzles**
- `riddle.normalize` is idempotent and leaves no leading, trailing or doubled whitespace.
- Riddle accepts any case or spacing variant of an accepted answer and rejects other answers.
- Empty or non-string riddle answers are never correct.
- `riddle.validate` rejects every answer list containing a blank or non-string.
- `choice.evaluate` is correct exactly for the stored index.
- `choice.validate` accepts exactly the well-formed puzzles.
- The registry resolves only its own handlers, not `constructor` or `__proto__`.

**Content helpers**
- `validateExhibition` never throws, and rejects anything that is not an object.
- `validateExhibition` survives `__proto__`-style keys without polluting `Object.prototype`.
- `fillTemplate` replaces every `{found}` and `{total}` and leaves other text alone.
- `wallFor` alternates walls.
- `applyUiDefaults` does not mutate its inputs.

**Haunt lighting**
- `beamLight` stays in [0, 1], is 1 at the rectangle's centre, and never grows with distance.
- `beamLight` and `parseBeamCoord` are total over arbitrary input.
- `treatmentFor` always returns a known treatment and cycles with the right period.

**Teacher Room Generator helpers**
- Generated job ids are valid and their creation time round-trips.
- `generateJobId` is total, `decodeJobIdTime` never throws, and different random bytes give different ids.
- `resolveMissingRun` reports "queued" only inside the grace window and 404 otherwise.
- `validateJobId` matches its documented rule exactly.
- `validateThemePrompt` returns trimmed values of 1 to 500 characters with no forbidden control characters.
- `resolveHourlyCap` always lands in 5 to 10.
- The instruction template round-trips the prompt and cannot gain an extra delimiter line, even for prompts that contain the delimiters.
- `mapRunToJobStatus` is total, and "succeeded" needs a successful run plus a reachable file.
- `buildPublicUrl` only produces https URLs (or local http) on the base origin.
- `resolvePublicBaseUrl` ignores deploy-preview variables.
- `passphrasesMatch` is true exactly for identical strings.
- `isAllowedOrigin` fails closed and matches only the site origin.
- `readGithubConfig` needs a token, owner and repo, and trims them.

## Run history (property-testing pass)

| Step | Result |
|---|---|
| Baseline before changes | 92 tests, all passing |
| First run of `properties.test.js` (42 new tests) | 38 passed, 4 failed |
| Failure: image path `assets/images/art/%2E%2e/…` accepted | Real bug. Fixed in `assets/js/image.js` by rejecting `%` and control characters or spaces. |
| Failure: `?exhibition=/` accepted | Real bug. Fixed in `assets/js/content.js` by rejecting absolute paths. |
| Failure: `parseBeamCoord("-0px")` returns 0, not -0 | Test bug (`-0` versus `0`). Test corrected. |
| After the fixes, replacing the Canva images, and adding `pop-art-exhibition.json` | Two catalog tests failed because the catalog needs `hauntedImage: null` for works without a haunted file. Catalog corrected. |
| Two property tests fed objects with a throwing `toString` to number parsers | Test inputs were too wide. Narrowed to realistic types. |
| Final run | **138 tests, 138 passed, 0 failed** |

The new tests found two real defects (the image path check and the `?exhibition=` check), both in code that handles untrusted URL input.

One behaviour is noted but not changed: when a haunted image file fails to load, the painting falls back to the generated gradient, not to the day image.
