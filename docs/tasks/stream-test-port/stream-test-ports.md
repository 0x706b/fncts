# Stream test ports

## Test-port tasks

- [x] **1. Establish the upstream inventory**
  - Pin `zio/zio@c2f7b147b64bb6b7459423da84975fe918cd2367`.
  - Track each active upstream test by suite, name, and source location.
  - Classify each test as pending, ported, already covered, API-blocked, or platform-specific.
  - Record evidence for existing coverage and reasons for exclusions.

- [x] **2. Port pure transformations and chunk-sensitive tests**
  - Cover supported filtering, sequential flatMap, flattening, accumulation, scans, splitting, taking, rechunking, sliding, and zip operations.
  - Preserve upstream empty-input, failure, laziness, and chunk-boundary cases.
  - Add only the generator helpers needed by these tests.

- [x] **3. Port constructor tests**
  - Cover supported environment, chunk, iterable, IO, repeat-IO, unfold, and unwrap constructors.
  - Preserve tests for evaluation timing, repeated execution, failure propagation, and chunk emission.
  - Classify Scala overload checks and Java-specific constructors separately.

- [x] **4. Port error, resource, and interruption tests**
  - Cover supported recovery, finalization, scoped execution, halt, and interruption operations.
  - Preserve assertions about failure causes, cleanup order, resource release, and cancellation.
  - Use explicit synchronization rather than timing assumptions.

- [x] **5. Port buffering and concurrency tests**
  - Cover supported buffering, broadcast, distribution, queue conversion, merging, and ordered/unordered concurrent mapping.
  - Add the upstream chunk-coordination helper where needed.
  - Preserve backpressure, shutdown, ordering, failure, and interruption checks.

- [x] **6. Port clock-driven tests**
  - Cover supported asynchronous aggregation, debounce, and throttle enforcement.
  - Use TestClock and explicit coordination.
  - Preserve idle-input, empty-chunk, timeout, cancellation, and token-accounting cases.

- [x] **7. Validate each batch before marking it complete**
  - Follow existing `suite`, `test.io`, and assertion conventions.
  - Preserve existing regression tests.
  - Run `pnpm build`, then `pnpm build-pack`, then `CI=1 pnpm --filter @fncts/io test run`.
  - Update the inventory with completed ports, blockers, and validation results.
  - Follow the bug workflow below for failures; do not weaken assertions or silently skip tests.

## Bug-encounter tasks

- [ ] **1. Isolate the failure**
  - Run the failing test independently.
  - Record the upstream reference, input, expected result, actual result, and reproduction command.

- [ ] **2. Verify the port**
  - Check API mappings, upstream semantics, assertions, generators, chunk boundaries, scopes, and synchronization.
  - Correct translation or test-harness mistakes without changing production behavior.
  - Classify missing APIs and platform differences as blockers, not implementation bugs.

- [ ] **3. Identify the root cause**
  - Inspect the implementation, callers, related helpers, and existing regression coverage.
  - Determine whether the defect belongs to Stream or a shared dependency.

- [ ] **4. Request approval before implementation changes**
  - Report the defect, affected files, smallest proposed fix, compatibility risks, and required validation.
  - Stop the affected port until the user approves the fix or deferral.
  - Do not add replacement APIs or broaden scope without approval.

- [ ] **5. Apply an approved fix**
  - Keep a minimal regression test that demonstrates the defect.
  - Fix the shared root cause using existing patterns.
  - Preserve error handling, cleanup, and public API behavior outside the approved change.

- [ ] **6. Validate and record the outcome**
  - Run `pnpm build`, then `pnpm build-pack`, then affected package tests with `CI=1`.
  - Confirm the regression and related tests pass.
  - Record the fix or approved deferral in the inventory.
  - Report checks not completed and any remaining risks.
