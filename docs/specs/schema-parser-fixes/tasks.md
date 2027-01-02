# Tasks: Schema parser fixes

Status: Planned. Implementation requires separate approval. [Requirements](./requirements.md) · [Design](./design.md)

Paths start at `packages/schema/`. Add the regression cases with each change. Exercise both parser directions and, for R3–R5 and R7, the public guard. Use the build and test sequence in task 8 for validation.

- [x] 1. Preserve accepted keys in `src/Parser/interpreter.ts` (R1).
  - Use a table with no prototype for declared keys and safe writes for both output paths as specified in the design.
  - In `test/Schema/struct.test.ts` and `record.test.ts`, use a computed `['__proto__']` field and JSON input with an own `__proto__` value of `{ "admin": true }`. Assert the output prototype, property descriptor, value and absence of inherited `admin`.
  - Cover an invalid value, ordinary and symbol keys, and a declared key that must bypass an index rule. Assert that strict mode does not report the declared key as unexpected.
- [x] 2. Compile consecutive encoder predicates once in `src/Parser/interpreter.ts` (R2).
  - Share the brand predicate logic with decoding. Collect consecutive wrappers, validate the decoded base, run the steps in order and invoke the base encoder as described in R2.
  - In `test/Schema/brand.test.ts` and `filter.test.ts`, count calls for one and twelve filters. Include a repeated predicate and a mixed chain around a number-to-string encoder. Assert inner-to-outer order, one transform call and the encoded string.
  - Test a wrong input type, a failed inner filter, multiple failed brands with and without `allErrors`, and an encoder failure. Assert the errors and that skipped steps make zero calls. Retain decode coverage.
- [x] 3. Remove inherited entries from both tables in `src/AST.ts` `getSearchTree` (R4).
  - In `test/Schema/union.test.ts`, cover `constructor` as a field name and `__proto__` as a tag. Assert success for matching inputs and failure for unlisted inherited names. Test `1` and `"1"` with distinct member constraints.
- [x] 4. Share safe tag lookup after task 3 (R3, R4).
  - Add the lookup from the design to `src/utils.ts`. Use it in `src/Parser/interpreter.ts` and `src/Guard.ts` without changing member order or failure handling.
  - In `test/Schema/union.test.ts`, use `{ kind: { toString: 0 } }`. Assert a normal failure or `false` without a match and success with an accepting fallback. Test another eligible tag and supported primitive tags, including `null`, `false` and bigint.
- [x] 5. Escape fixed template text in `src/utils.ts` (R5).
  - In `test/Schema/templateLiteral.test.ts`, match a literal `[` prefix, a backslash between slots and a `.com` suffix. Reject `Xcom` in place of `.com`. Retain positive and negative cases for string and numeric slots and whole-input matching.
- [x] 6. Skip ignored indices in `src/Parser/interpreter.ts` (R6).
  - In `test/Schema/tuple.test.ts`, test exact length, missing elements and an extra element with a throwing getter. With extras allowed, assert trimmed success and a retained error for an invalid declared element under `allErrors`.
  - With ordinary extra values in strict mode, assert the first unexpected index and all unexpected indices. Keep rest and tail cases passing.
- [x] 7. Align empty type literals in `src/Parser/interpreter.ts` and `src/Guard.ts` (R7).
  - In `test/Schema/struct.test.ts`, assert type failures and guard rejection for `null` and `undefined`. Assert success for `false`, `0`, `""`, an array and an object. Assert that the parser returns the original values.
- [x] 8. Validate the combined changes after tasks 1–7 (R1–R7).
  - From the repository root, run `pnpm build`. If it succeeds, run `pnpm build-pack && CI=1 pnpm --filter @fncts/schema test run`.
  - Record any failure. Make sure that the package tests pass and that the changes introduce no new public signatures or dependencies.
