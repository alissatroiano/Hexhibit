<<<<<<< HEAD
﻿# Implementation Plan

- [x] 1. Write bug condition exploration test
=======
# Implementation Plan

- [ ] 1. Write bug condition exploration test
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
  - **Property 1: Bug Condition** - Message construction never throws
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior and validates the fix when it passes after implementation
  - **GOAL**: Show that the failure comes from the `` `non-finite for ${String(v)}` `` message template and not from `parseBeamCoord`
  - **Scoped PBT Approach**: The bug is deterministic for objects whose `String(v)` throws, so scope the property to the concrete cases below
  - Reproduce with the known seed: run `node --test test/properties.test.js` through a run of the "beamLight and parseBeamCoord are total over arbitrary input" property with `fc.assert` options `{ seed: -919800028, path: "6:1:0:0:77:77" }`. Use a temporary scratch copy or temporary options, not a committed change.
  - Pin the examples in the second `fc.assert` with `examples: [[{ toString: [] }, 1], [{ toString: 0 }, 1], [{ toString: {} }, 1], [Object.create(null), 1]]`
  - Direct check: `parseBeamCoord({ toString: [] }, 1) === 0.5` while `String({ toString: [] })` throws `TypeError: Cannot convert object to primitive value`
  - Assert the expected behavior: message construction does not throw and the outcome depends only on `parseBeamCoord(v, size)` returning a number (finite for non-string `v`)
  - Run on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS with `TypeError: Cannot convert object to primitive value` raised from the `assert.ok` message argument (this proves the bug exists)
  - Document counterexamples found (for example `[{"toString":0},1]`, `[{"toString":{}},1]`, `[{"toString":[]},1]`)
  - Mark task complete when the test is written, run, and the failure is documented
  - _Requirements: 1.1, 1.2, 1.3_

<<<<<<< HEAD
- [x] 2. Write preservation property tests (BEFORE implementing fix)
=======
- [ ] 2. Write preservation property tests (BEFORE implementing fix)
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
  - **Property 2: Preservation** - Real defects still fail and other behavior is unchanged
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code: string inputs (`"123px"`, `"50%"`, unparsable strings), numbers and plain objects with a callable `toString` pass the second `fc.assert`
  - Observe on UNFIXED code: the first (`beamLight`) and third (`px` and `%` parsing) `fc.assert` blocks pass
  - Observe on UNFIXED code: a temporary mutation of `parseBeamCoord` to return `NaN` for a number input fails the property (baseline for real-defect detection)
  - Write property-based tests (`fc.anything()` filtered to inputs where `String(v)` succeeds, plus `fc.integer({ min: 1, max: 4000 })`) asserting `parseBeamCoord` returns a number, finite for non-string `v`, and `beamLight` returns a number in [0, 1] and `0` for non-finite input
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

<<<<<<< HEAD
- [x] 3. Fix for the eager `String(v)` message in the parseBeamCoord totality property

  - [x] 3.1 Implement the fix
=======
- [ ] 3. Fix for the eager `String(v)` message in the parseBeamCoord totality property

  - [ ] 3.1 Implement the fix
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
    - In `test/properties.test.js`, add `import { inspect } from "node:util";` if it is not already imported
    - Add a `describeValue(v)` helper near the top of the file that returns `inspect(v, { depth: 2, breakLength: Infinity })` inside a `try/catch`, falling back to `Object.prototype.toString.call(v)` inside its own `try/catch`, and then to the constant `"<unprintable>"`. It must always return a string and never throw.
    - Replace `` `non-finite for ${String(v)}` `` in the second `fc.assert` of "beamLight and parseBeamCoord are total over arbitrary input" with `` `non-finite for ${describeValue(v)}` ``
    - Keep `assert.equal(typeof n, "number")` and the `Number.isFinite(n) || typeof v === "string"` check unchanged
    - Add unit tests for `describeValue`: `{ toString: [] }`, `{ toString: 0 }`, `{ toString: {} }`, `Object.create(null)`, `Symbol()`, `-0`, `NaN`, a circular object, an object with a throwing getter, a plain string and a plain number all return a string
    - Add a property test that `describeValue(fc.anything())` never throws and always returns a string
    - Keep the pinned `examples` for the three observed counterexamples in the second `fc.assert`
    - Do not touch `assets/js/haunt.js` or `assets/js/flashlight.js`
    - _Bug_Condition: isBugCondition(X) where typeof v = "object" AND v is not null AND String(v) throws_
    - _Expected_Behavior: message construction never throws, and the outcome depends only on parseBeamCoord(v, size) returning a number (finite for non-string v)_
    - _Preservation: real defects (non-number result, or non-finite result for non-string v) still fail; beamLight, initFlashlight, other tests and production files unchanged_
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

<<<<<<< HEAD
  - [x] 3.2 Verify bug condition exploration test now passes
=======
  - [ ] 3.2 Verify bug condition exploration test now passes
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
    - **Property 1: Expected Behavior** - Message construction never throws
    - **IMPORTANT**: Re-run the SAME test from task 1. Do NOT write a new test.
    - Re-run the seed `-919800028` with path `6:1:0:0:77:77`, the pinned examples and the direct check
    - **EXPECTED OUTCOME**: Test PASSES (confirms the bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3_

<<<<<<< HEAD
  - [x] 3.3 Verify preservation tests still pass
=======
  - [ ] 3.3 Verify preservation tests still pass
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
    - **Property 2: Preservation** - Real defects still fail and other behavior is unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run the preservation property tests from task 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

<<<<<<< HEAD
  - [x] 3.4 Verify the property still fails on a real defect
=======
  - [ ] 3.4 Verify the property still fails on a real defect
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
    - Temporarily change `parseBeamCoord` in `assets/js/haunt.js` to return `NaN` for a number input, run `node --test test/properties.test.js`, and confirm the property fails with a readable message from `describeValue` and not a TypeError
    - Also confirm a non-number result (for example a string) fails `assert.equal(typeof n, "number")`
    - Revert the temporary change and confirm `git diff` shows no change to `assets/js/haunt.js`
    - _Requirements: 2.3, 3.3_

<<<<<<< HEAD
  - [x] 3.5 Run the suite repeatedly to confirm the flake is gone
=======
  - [ ] 3.5 Run the suite repeatedly to confirm the flake is gone
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
    - Run `node --test` at least 20 times in a row (for example in PowerShell: `1..20 | ForEach-Object { node --test; if ($LASTEXITCODE -ne 0) { "FAIL on run $_"; break } }`). The original flake rate was about 1 in 3, so 20 passes is strong evidence.
    - Run the full suite once with and without `content/pop-art-exhibition.json` (move the file aside temporarily, then restore it) and confirm the same result
    - Confirm `git diff` touches only `test/properties.test.js`
    - _Requirements: 2.1, 2.2, 3.5, 3.6_

<<<<<<< HEAD
- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

=======
- [ ] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
>>>>>>> 3488efc4b5df9ba21b5a0289dc7aeed18517e9f2
