# Implementation plan: Channel performance

Complete the [benchmark workspace](../benchmark-workspace/tasks.md) first. Follow the [design](design.md) in order. Each task depends on the preceding task. [Requirements](requirements.md) use the prefix C.

- [x] 1. Add the Channel suite without changing production code.
  - Register `channel` in `packages/benchmarks/src/suites.ts`. Add `src/channel.ts`, the workspace dependencies and build references, and update `pnpm-lock.yaml` with pnpm.
  - Implement all sequential and concurrent cases in the workload table. Check output, completion and cleanup outside the timer. Try an incorrect expected value to make sure that a bad result rejects the run.
  - _Requirements: C1, C4_
- [x] 2. Establish the baseline.
  - Run `pnpm build`, then `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run`. Run `pnpm --filter @fncts/benchmarks bench channel` and preserve the build and suite for paired comparisons. Record the environment and parameters.
  - Profile both groups separately from timing. Identify the costs that justify each candidate. Keep the unchanged baseline available for the final comparison.
  - _Requirements: C1, C4_
- [x] 3. Characterize existing behavior.
  - Extend `packages/io/test/channel.test.ts` with the executor, child cleanup, handoff, merge, ordered mapping, and interruption checks in the design. Reuse existing cases where they cover the same behavior. Include the `Stream.mapIOConcurrently` caller. Run these checks on the baseline before changing internals.
  - Do not assert the new early-start behavior on the unchanged implementation.
  - _Requirements: C2, C3_
- [x] 4. Optimize measured executor paths.
  - Evaluate `doneStack` and finalizer handling together in `internal/ChannelExecutor.ts`. Check success, halt and close paths. Evaluate `readUpstream` and child scheduling separately. Exercise both scoped runs and pulls.
  - For each candidate, rebuild, run the affected tests, and compare paired measurements as specified in the design. Discard unsupported changes and record skipped candidates and reasons.
  - _Requirements: C1, C2, C4_
- [x] 5. Optimize measured handoff and merge paths.
  - Evaluate safe allocation reductions in `internal/SingleProducerAsyncInput.ts`, `api/mergeWith.ts`, and `api/mergeAllWith.ts`. Preserve the state transitions, backpressure, and cancellation protocols. Repeat the checks from task 4 for each change.
  - _Requirements: C1, C3, C4_
- [x] 6. Rewrite ordered mapping to queue fiber handles.
  - Add the full-queue early-start and shutdown tests from the design. Exercise stalled and completed pending offers, permit and latch waits, ordered failure, terminal barriers, worker cleanup and fiber-local isolation.
  - In `api/mapOutConcurrentIO.ts`, replace queued result effects and per-element result futures with ordered handles and terminal exits. Implement producer supervision, permit and latch ordering, interruptible waits, upstream failure signaling, and exit replay. Keep at most one pending offer and `n` active mappers.
  - Document the side-effect timing change on the Channel and Stream operators. Run the compatibility and new behavior checks and measure this rewrite separately. If the rewrite fails the acceptance criteria, report the conflict.
  - _Requirements: C1, C3, C4_
- [x] 7. Validate the combined candidate.
  - Run `pnpm build`, then `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run`. Recheck the workspace smoke suite.
  - Run five alternating fresh-process pairs with identical harnesses. Retain all ten reports and the environment details. Apply the formula in the design to every case. Check the calculation against ties, four agreeing pairs, noise equality and a regression.
  - Report gains, regressions, inconclusive cases and any missing evidence. Withhold acceptance unless all correctness checks pass, both groups improve and no case regresses.
  - _Requirements: C1, C2, C3, C4_
