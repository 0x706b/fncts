# Implementation Plan: FiberRuntime Refactor

- [x] 1. Fix foundation utilities in `@fncts/io` and `@fncts/base`
- [x] 1.1 Fix `RuntimeFlags.Patch` 16-bit masking and export interruption patch constants
  - Update `base` from `0xffffffff | 0` to `0xffff` in `packages/io/src/RuntimeFlags/Patch.ts`
  - Mask `active` with `0xffff` and use bitwise OR (`|`) instead of `+` in `makeRuntimeFlagsPatch`
  - Export `enableInterruption` and `disableInterruption` constants for `ignoreFlagsUpdate`
  - _Requirements: R4.1, R4.2, R4.3_

- [x] 1.2 Share a single static `FinalizationRegistry` in `IterableWeakSet`
  - Replace the per-instance `finalizationGroup` field in `packages/base/src/collection/weak/IterableWeakSet.ts` with a `private static readonly finalizationGroup`
  - Update `add()`, `delete()`, and `clear()` to use `IterableWeakSet.finalizationGroup`
  - _Requirements: R3.8_

- [x] 2. Harden `Scheduler`, `Runtime`, `fork`, and `raceWith`
- [x] 2.1 Harden `AsyncScheduler` and `StagedScheduler`
  - Replace `ListBuffer` with plain `Array<() => void>` in `AsyncScheduler` and `StagedScheduler` (`packages/io/src/internal/Scheduler.ts`)
  - Lower `AsyncScheduler` microtask starvation depth from `2048` to `64`
  - Wrap `AsyncScheduler.starveInternal()` execution in `try/finally`, preserving any remaining tasks in `toRun` after a throwing task and rescheduling or resetting `this.running = false`
  - Wrap `StagedScheduler.flush()` in `try/finally` so `this.tasks = []` and `this.deferred = true` are always set
  - _Requirements: R8.1, R8.2, R8.3, R8.4_

- [x] 2.2 Fix `Runtime` initialization, `fork`, and `raceWith`
  - Pass `this.runtimeFlags` instead of hardcoded flags in `Runtime.makeFiber()` and `Runtime.unsafeRunOrFork()` (`packages/io/src/IO/runtime.ts`)
  - Install `scheduler` into `FiberRef.currentScheduler` in `Runtime.unsafeRunOrFork()` before creating and starting the fiber
  - Remove duplicate `supervisor.unsafeOnEnd` observers from `packages/io/src/IO/runtime.ts` and `packages/io/src/IO/api/fork.ts`
  - Replace `new AtomicBoolean(true)` in `packages/io/src/IO/api/raceWith.ts` with a plain `let active = true` closure boolean and remove the `AtomicBoolean` import
  - _Requirements: R5.4, R8.5, R8.6, R9.1, R9.2_

- [x] 3. Refactor `FiberRuntime`, `FiberScope`, and remove `FiberMessage`
- [x] 3.1 Replace `inbox` and `FiberMessage` with direct single-threaded fiber control
  - Remove `inbox`, `tell()`, `tellAddChild()`, `tellAddChildren()`, `drainQueueWhileRunning()`, `drainQueueAfterAsync()`, `drainQueueOnCurrentThread()`, `evaluateMessageWhileSuspended()`, and `EvaluationSignal` from `packages/io/src/Fiber/FiberRuntime.ts`
  - Add `_nextEffect`, `_scheduled`, and `_pendingInterrupt` state fields with `scheduleResume(effect)` and simplified `run()`, `start()`, `startFork()`, `startConcurrently()`, `startSuspended()`, `resume()`, and `tellInterrupt(cause)`
  - Update `packages/io/src/FiberScope/definition.ts` to call `parent.addChild(child)` and `parent.addChildren(children)` directly and remove the unused `FiberMessage` import
  - Delete `packages/io/src/Fiber/FiberMessage.ts` and remove its export from `packages/io/src/Fiber.ts`
  - _Requirements: R2.1, R2.2, R2.3, R2.4, R2.5, R2.6, R2.7_

- [x] 3.2 Fix liveness, child management, observers, and cached `FiberRef`s on `FiberRuntime`
  - Fix `isAlive()` (`this._exitValue === null`) and `isDone()` (`this._exitValue !== null`)
  - Update `addChild()` to enforce parent and child liveness and interruption rules; let `addChildren()` delegate to it
  - Filter `child.isAlive()` in `childrenChunk()`, `sendInterruptSignalToAllChildren()`, and `interruptAllChildren()`, returning `null` from `interruptAllChildren()` when no live child remains
  - Await a `childrenChunk()` snapshot after signaling children, retaining `_children` until none remain alive so emergency cleanup can find them during a failed wait
  - Replace immutable `List` `observers` with a lazy `Set` for O(1) `addObserver`/`removeObserver` and FIFO notification in `setExitValue()`
  - Fix `getFiberRef()` to perform a single `HashMap` lookup and cache `_maxFiberOps`, `_currentScheduler`, `_currentSupervisor`, and `_isInterrupted` on `FiberRuntime`, synced in `constructor`, `setFiberRef()`, `setFiberRefs()`, `deleteFiberRef()`, and `addInterruptedCause()`; construction and `setFiberRefs()` reuse `syncAllCachedFiberRefs()` with typed field defaults
  - Fix `generateStackTrace()` off-by-one (`Math.min(stack.length, size) - 1`) and `updateLastTrace()` (`newTrace != null`)
  - Fix `getStatus()` to return `Running` when `this.running || this._scheduled || this._nextEffect !== null` (after checking `this._exitValue !== null`)
  - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R5.3, R6.3, R6.4, R6.5, R6.6, R7.1, R7.2, R7.3_

- [x] 3.3 Convert `runLoop` to a flat iterative loop with `WhileLoop` fix and ZIO 2.x hardening
  - Remove `minStackIndex`, `startStackIndex`, `currentDepth`, `currentOps`, `MAX_DEPTH_BEFORE_TRAMPOLINE`, and all recursive `runLoop` calls in `packages/io/src/Fiber/FiberRuntime.ts`
  - Implement iterative handling for `OnSuccess` (with fast paths for `IO.unit` and `IOTag.Sync`), `OnSuccessAndFailure`, `UpdateRuntimeFlagsWithin`, and `WhileLoop` (including unwinding `IOTag.WhileLoop` in `SucceedNow` and `Sync`)
  - Check `_pendingInterrupt` at the top of `runLoop` and after ordinary or fused `Sync`, before success or its continuation; preserve uninterruptible regions
  - Check `ops > this._maxFiberOps && this._runtimeFlags.cooperativeYielding` for cooperative yielding
  - Add `ignoreFlagsUpdate(patch, stackIndex)` during stack unwinding of `IOTag.UpdateRuntimeFlags` in `SucceedNow`, `Sync`, and `Fail`
  - Update `IOTag.Async` and `initiateAsync()` to resume immediately from `_nextEffect`, clear `_asyncContWith` and `_blockingOn` on synchronous completion, leave `_asyncContWith = null` when uninterruptible, and set `_blockingOn` only on actual suspension
  - Implement `handleFatalError()` (via `FiberRef.currentReportFatal`) and defect-loop protection (`isDefect`, `_unwound`, `endAbruptly()`) in `evaluateEffect()`
  - Ensure execution hooks use `_currentSupervisor` only when it is not `Supervisor.none`; `setExitValue()` marks the fiber done before calling the captured lifecycle supervisor's `unsafeOnEnd`, then notifies observers
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R1.8, R4.4, R5.1, R5.2, R5.4, R6.1, R6.2, R7.4, R7.5_

- [x] 4. Add regression tests and validate builds
- [x] 4.1 Add `@fncts/io` tests for `FiberRuntime`, `RuntimeFlags.Patch`, `Scheduler`, `Runtime`, and `raceWith`
  - Add tests in `packages/io/test/fiberRuntime.test.ts` covering:
    - `WhileLoop` with `IO.async` and `IO.yieldNow` bodies, and parent exit awaiting multiple async children
    - Deep `flatMap` chain (2,500+ frames) without stack overflow
    - `isAlive()`, `isDone()`, `addChild()`, and `addChildren()` on live, interrupted, and completed parents
    - `RuntimeFlags.Patch` `diff`, `exclude`, `patch`, and `Fiber.inheritAll`
    - `ignoreFlagsUpdate` across adjacent uninterruptible regions (`uninterruptibleMask`)
    - Synchronous `IO.async` callback leaving `fiber.status` as `Running`
    - Supervisor `unsafeOnEnd` called exactly once for root and forked fibers
    - Cooperative yielding enabled vs disabled and dynamic `FiberRef.currentMaxFiberOps` updates
    - `generateStackTrace()` after popping frames below index 128 and `updateLastTrace(undefined)` preservation
    - FIFO observer order, `removeObserver()`, `FiberRef.currentReportFatal` on fatal errors, and `endAbruptly()` defect-loop termination (e.g., `RuntimeFlag.OpSupervision` with a throwing `unsafeOnEffect` supervisor)
    - `AsyncScheduler` recovery after a throwing task and `Runtime.unsafeRun` / `unsafeRunOrFork` with `IO.yieldNow` and `IO.fork`
    - `raceWith` single-winner behavior
  - _Requirements: R1, R2, R3, R4, R5, R6, R7, R8, R9_

- [x] 4.2 Add `@fncts/base` test for `IterableWeakSet`
  - Add or update unit tests in `packages/base/test/` verifying `IterableWeakSet` `add`, `has`, `delete`, `clear`, `size`, and iteration across multiple instances sharing the static `FinalizationRegistry`
  - _Requirements: R3.8_

- [x] 4.3 Run full build and test validation
  - Run `pnpm build`
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
  - Run `CI=1 pnpm --filter @fncts/io test run`
  - _Requirements: R1, R2, R3, R4, R5, R6, R7, R8, R9_

## Review follow-up

The checks above record the original implementation. The following work addresses the implementation review and requires fresh validation.

- [x] 5.1 Make interruption propagation stack-safe and honor interruption after synchronous code
  - Use an explicit work list for descendant interruption, not recursive `tellInterrupt()` calls
  - Check effective pending interruption after terminal `Sync` and fused `Sync`/`OnSuccess`, before success or its continuation; preserve uninterruptible regions
  - Add regressions for a 10,000-fiber chain and both synchronous paths
  - _Requirements: R1.3, R2.4_

- [x] 5.2 Complete lifecycle cleanup outside a failing interpreter
  - On emergency termination, clear interpreter state, interrupt live children, and await them with direct observers before publishing the parent exit
  - Mark the parent done before invoking `unsafeOnEnd` exactly once, then notify observers; a child registered by the hook must be interrupted without retention
  - Extend the emergency termination test to cover child interruption and waiting, the end hook, and throwing observers; add an end-hook child registration regression
  - _Requirements: R1.7, R3.5, R5.4, R5.5, R7.5, R7.6_

- [x] 5.3 Report fatal errors once and remove duplicate initialization rules
  - Rethrow fatal async-registration errors to the outer execution boundary; handle fatal completion-hook and observer errors directly outside the interpreter catch, without catching the reporter's own exception again
  - Add an async-registration fatal error regression whose reporter throws
  - Delegate `addChildren()` to `addChild()`; let construction and `setFiberRefs()` reuse `syncAllCachedFiberRefs()` with typed field defaults
  - _Requirements: R3.6, R6.4, R7.4_

- [x] 5.4 Validate the review fixes
  - Run `pnpm build`
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
  - Run `CI=1 pnpm --filter @fncts/io test run`
  - _Requirements: R1, R2, R3, R5, R6, R7_

- [x] 6.1 Bound staged synchronous execution without changing short yield/join behavior
  - Stop `StagedScheduler.flush()` when the root is done or 1,024 scheduled tasks have run
  - Transfer unexecuted tasks to `defaultScheduler` in FIFO order on completion, budget exhaustion, and task exceptions; defer future tasks behind them
  - Add regressions for a completed root with a yielding daemon, a suspended root with a runnable daemon, FIFO transfer at the budget, and existing synchronous yield/join behavior
  - _Requirements: R8.4, R8.6, R8.7_

- [x] 6.2 Preserve the startup supervisor for full lifecycle cleanup
  - Capture the construction-time supervisor separately from mutable execution-hook supervision
  - Use it for exactly one end notification on normal and emergency exit
  - Add root/child supervisor-change tests with and without yielding, and change supervisors before emergency termination
  - _Requirements: R5.4, R7.5_

- [x] 6.3 Preserve the final WhileLoop interruption checkpoint
  - Dispatch `IO.unit` after the final `process()`/`check()` instead of unwinding further success frames immediately
  - Add regressions for final process/check interruption suppressing an outer success continuation
  - _Requirements: R1.5_

- [x] 6.4 Validate the three review fixes
  - Run `pnpm build`
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base --filter @fncts/io test run`
  - Validation passed: base 2,121 tests across 36 files; io 557 tests across 9 files
  - _Requirements: R1.5, R5.4, R7.5, R8.4, R8.6, R8.7_
