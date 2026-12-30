# Tasks: Guard correctness

Status: Planning only. Implementation is not authorized. See [Requirements](./requirements.md) and [Design](./design.md).

Follow the tasks in order. Use `packages/base/src/data/Guard/api.ts` for the runtime and derivation changes unless a task names another path. Use the test matrix in the design for the expected results.

- [x] 1. Create `packages/base/test/data/Guard.test.ts` with the regression cases for R1–R6.
  - Exercise explicit constructors and real derivation in the base test harness. Include compile-time assertions for widening, optional tuples, and inferred brand results. Add cases that expose the current wrong selections, tuple exception, and missing field and element tests.
  - Record compile failures separately from runtime failures. If one case prevents compilation, isolate the failing case while diagnosing it and restore it for final validation.
- [x] 2. Fix built-in selection and nullable composition (R1, R3, R6).
  - Keep existing primitive values and names. Replace broad implicit evidence with exact rules, including symbol support. Remove only the competing Guard registrations in `packages/base/src/data/{string,boolean,bigint}/instances.ts`.
  - Compose `nullable` explicitly. Confirm the R1 cases and `PropertyKey` selection before relying on these rules in later work. If a compiler issue prevents this, stop and report it instead of changing TypeScript Plus.
- [x] 3. Share object tests and correct field and key handling (R2, R3, R6).
  - Use `isRecord`, own field maps, safe membership tests, and optional guards that retain `null`. Exercise the R2 cases for structs, partials, and derived fields.
  - Replace the derived `{}` boundary with the shared record scan. Preserve the string and symbol distinction. Remove the duplicate `record` annotation. Run the R3 cases for both domains.
- [x] 4. Correct sequence guards (R4, R6).
  - Share indexed scans, enforce non-empty inputs, and keep only the exact ordinary readonly array rule. Retain the public immutable helpers. Test each array entry point with the R4 cases.
  - Separate required and optional tuple components. Keep fixed calls compatible. Enforce both bounds before reading elements. Confirm that short and long inputs return `false` and that optional positions work in real derived guards.
- [x] 5. Correct validation result types (R5, R6).
  - Intersect all brand markers and preserve the base for zero validations. Confirm the inferred types and runtime order with the R5 cases.
- [x] 6. Validate the full change (R1–R6).
  - Inspect the public exports, annotation counts, shared loops, and test matrix. Make sure that all cases are active and that the diff stays within scope.
  - Run `pnpm build`. If it succeeds, run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`. Always build before CI tests. Record any unresolved failures. Do not mark the work complete if required cases fail.
