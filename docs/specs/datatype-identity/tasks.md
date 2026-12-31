# Tasks: Datatype identity and observable delivery

Status: Planned. Implementation has not started. [Requirements](./requirements.md) · [Design](./design.md)

Follow the order below. Add the relevant D5 assertions with each guard change. Keep shared marker producers and their guard in the same change. Paths are relative to `packages/` unless stated otherwise.

- [x] 1. Correct `base/src/data/CaseClass.ts` and its tests (R1, R5 · D1, D5).
  - [x] 1.1 Add runtime cases for genuine and invalid key lists and type cases for instance narrowing and the static contract.
  - [x] 1.2 Remove the nonexistent constructor member and narrow the predicate to `CaseArgs` with the inherited string-list rule. Preserve construction, tagged subclasses and copy.
- [x] 2. Establish the migration list and constant-marker predicate (R2, R5 · D2, D5).
  - [x] 2.1 Trace all public TypeId guards, producers, registered keys, subclasses and cloning callers across packages. Record lost behavior, exclusions, test locations and affected package names. Resolve any mixed plain-object conflict before migration.
  - [x] 2.2 Add the inherited constant-marker test alongside the existing predicates in `base/src/util/predicates.ts`. Cover own, shadowing, inherited correct and incorrect markers and non-objects. Do not change `hasProperty`.
- [x] 3. Migrate the families selected in task 2 (R2, R5 · D2, D5).
  - [x] 3.1 Migrate base collections, control and data families to typed prototype getters and the new predicate. Include each variant and the D5 guard cases. Coordinate shared IO fields with 3.2.
  - [x] 3.2 Change `isIO` and all IO producers together, including `IOPrimitive`, `IO`, `STM`, `Maybe`, `Either`, `Exit` and `Tag`. Test shared identities without introducing a base dependency on IO.
  - [x] 3.3 Migrate remaining selected IO families and test every implementation of each marker, including both Fiber implementations where selected.
  - [x] 3.4 Migrate selected observable families, including inherited subscription identity. Require the two callable methods in `isObservable` and test each missing method.
  - [x] 3.5 Complete the inventory for HTTP, schema, test and any remaining packages. Migrate selected guards and producers with their tests. Compare the inventory with the diff to catch omissions and unrelated changes.
- [x] 4. Correct observable conversion and delivery after 3.4 (R3, R5 · D3, D5).
  - [x] 4.1 Add the single two-copy integration example in `observable/test/observable.test.ts`. Establish distinct constructors and test identity, ordered burst delivery and completion. Add iterator unit cases for queued failure, empty completion and a single waiting read that receives a value, failure or completion without an intervening value. In the waiting-value case, emit two values and fail synchronously before awaiting. Assert both values in order and then the original failure.
  - [x] 4.2 Use `isObservable` first in `observable/src/Observable/api.ts` without changing other conversions. Drain queued values before either terminal result in `Observable/definition.ts`. Resolve a waiting read with an iterator result, including immediate completion without a value. Clear the callbacks synchronously on settlement and preserve the original rejection cause.
- [x] 5. Convert handoff variants in `io/src/Stream/internal/Handoff.ts` (R4 · D4, D5).
  - [x] 5.1 Keep the variant type names and tags. Replace constructors with typed literals at all state transitions and signal factories. Remove the four symbol exports. Keep the companion, matching API and `Handoff` class.
  - [x] 5.2 Compare wait and wake-up paths, poll results and signal payloads with D4. Search for stale imports and constructor uses, including `Stream/api.ts` and `Stream/internal/DebounceState.ts`. Retain existing stream coverage.
- [x] 6. Validate the complete change from the repository root after tasks 1–5 (R1–R5 · D5).
  - [x] 6.1 Run `pnpm build`. Confirm the corrected type contracts, TypeScript Plus operations and stream callers compile.
  - [x] 6.2 After the build succeeds, run `pnpm build-pack`. Only after it succeeds, run `CI=1 pnpm --filter <package-name> test run` for each affected package with tests. Substitute `@fncts/base`, `@fncts/io`, `@fncts/observable` and any additional affected names from task 2.
  - [x] 6.3 Compare test results with the guard inventory and D5. Report failures, missing coverage and the two compatibility breaks: older marker layouts and removed handoff runtime imports.
