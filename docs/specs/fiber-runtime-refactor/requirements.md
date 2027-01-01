# Requirements Document: FiberRuntime Refactor

## Overview

This specification defines correctness fixes, single-threaded JavaScript runtime simplifications, and upstream ZIO 2.x safety improvements for `FiberRuntime` and its supporting runtime modules in `@fncts/io` and `@fncts/base`. Because JavaScript executes fibers cooperatively on a single thread, `FiberRuntime` can replace its multi-threaded actor mailbox (`inbox` and `FiberMessage`), recursive `runLoop` calls, and repeated `FiberRefs` lookups with direct synchronous state updates and a flat iterative execution loop while keeping weak child tracking via `IterableWeakSet`.

## User Roles

- Library consumer: runs `IO` programs through `Runtime`, forks and interrupts fibers, attaches supervisors or observers, and configures `RuntimeFlags` or `FiberRef` values.
- Internal caller: uses `FiberRuntime`, `FiberScope`, `RuntimeFlags.Patch`, `Scheduler`, and `IterableWeakSet` inside `@fncts/io` and `@fncts/base`.
- Maintainer: builds and tests `@fncts/io` and `@fncts/base` without modifying unrelated concurrency primitives.

## Requirements

### R1: Flat Iterative Run Loop and WhileLoop Suspension Safety

User Story: As a library consumer, I want deeply nested effects and loops with asynchronous or yielding bodies to execute completely without overflowing the JavaScript call stack or dropping iterations.

Acceptance Criteria:

1. WHEN `FiberRuntime` evaluates `IOTag.OnSuccess`, `IOTag.OnSuccessAndFailure`, `IOTag.UpdateRuntimeFlagsWithin`, or `IOTag.WhileLoop` THEN `runLoop` SHALL execute iteratively using `this._stack` without making recursive calls to `runLoop`.
2. WHEN `FiberRuntime` evaluates `IOTag.OnSuccess` AND `first === IO.unit` THEN `runLoop` SHALL invoke the continuation directly with `undefined` without pushing a stack frame.
3. WHEN `FiberRuntime` evaluates `IOTag.OnSuccess` AND `first._ioOpCode === IOTag.Sync` THEN `runLoop` SHALL update `_lastTrace` to `first.trace`, evaluate `first.i0()`, and, unless a pending interrupt is effective, invoke the continuation without pushing a stack frame.
4. WHEN `FiberRuntime` evaluates `IOTag.WhileLoop` AND `body()` suspends via `IOTag.Async`, `IOTag.YieldNow`, or cooperative op-count yielding THEN upon resumption and completion of `body()` `runLoop` SHALL call `process(value)`, re-evaluate `check()`, and continue iterating until `check()` returns `false` or `body()` fails.
5. WHEN `IOTag.WhileLoop` completes all iterations normally THEN `runLoop` SHALL pop the `WhileLoop` frame and dispatch `IO.unit` through the outer interpreter loop before unwinding further success frames or publishing success, so interruption raised by the final `process()` or `check()` is honored when interruptible.
6. WHEN `body()` inside `IOTag.WhileLoop` fails THEN `runLoop` SHALL unwind past the `WhileLoop` frame to the nearest failure handler or return the failure exit.
7. WHEN a parent fiber exits with multiple live child fibers that finish asynchronously THEN `interruptAllChildren()` SHALL await every live child fiber before the parent fiber completes.
8. WHEN a program chains 2,000 or more `flatMap` calls synchronously THEN `runLoop` SHALL complete without throwing a call-stack overflow error and without allocating intermediate `Exit` values for each `flatMap`.

Edge Cases:

- If `check()` returns `false` on entry to `IOTag.WhileLoop`, `body()` and `process()` must not run and the loop must complete with `undefined`.
- If `check()` or `process()` throws a synchronous exception, `evaluateEffect` must catch it and turn it into a failure cause (or fatal error if `isFatal(t)` is true).

### R2: Direct Single-Threaded Fiber Control Without Actor Mailbox

User Story: As a maintainer, I want `FiberRuntime` to use direct synchronous operations and a single pending resumption slot instead of an actor mailbox, so that single-threaded JavaScript execution avoids per-op queue polling and per-fiber queue allocations.

Acceptance Criteria:

1. WHEN `FiberRuntime` is constructed THEN it SHALL NOT allocate a `LinkedQueue` or `inbox` field.
2. WHEN `FiberRuntime.runLoop` executes an operation THEN it SHALL NOT poll a message queue on every operation.
3. WHEN `FiberScope.Local.unsafeAdd()` or `FiberScope.Local.unsafeAddAll()` adds children to a parent fiber THEN it SHALL call `parent.addChild(child)` or `parent.addChildren(children)` directly without allocating closures or scheduling a task.
4. WHEN `tellInterrupt(cause)` is called on a fiber THEN `FiberRuntime` SHALL record `cause` in `FiberRef.interruptedCause`, set `_isInterrupted = true`, interrupt live descendants with an iterative work list, and if `_asyncContWith !== null` invoke `_asyncContWith` with `IO.failCauseNow(this.getInterruptedCause())`. Descendant traversal SHALL NOT grow the JavaScript call stack with fiber-tree depth.
5. WHEN `FiberRuntime` needs to resume asynchronously via `startFork()`, `startConcurrently()`, `resume()`, an async callback, `YieldNow`, or cooperative yielding THEN `FiberRuntime` SHALL store the pending effect in `_nextEffect` and schedule at most one task via `_scheduled` on the cached scheduler when `!this.running`.
6. WHEN `start()` runs synchronously on a non-running fiber AND `evaluateEffect()` returns `null` with a pending `_nextEffect` THEN `start()` SHALL schedule resumption on the cached scheduler in its `finally` block.
7. WHEN `FiberMessage.ts` is removed THEN `Fiber.ts` SHALL NOT export `FiberMessage`, and no file in the repository SHALL import `FiberMessage`.

Edge Cases:

- If synchronous user code inside `Sync`, `Stateful`, or an `Async` registration calls `tellInterrupt` on the currently running fiber, `_isInterrupted` becomes `true` immediately. After ordinary or fused `Sync` execution, `runLoop` must check for effective interruption before returning success or invoking a success continuation. An uninterruptible region must still defer interruption.
- If a second resumption is attempted while a fiber already has a pending `_nextEffect` from a double-invoked external callback, the callback guard `alreadyCalled` must ignore the duplicate call.
- If `start()` is called on a fiber that is already running, it must schedule the effect via the pending resumption path rather than starting a second nested `evaluateEffect()`.

### R3: Fiber Liveness, Child Registration, and Weak Child Tracking

User Story: As a library consumer, I want fiber liveness queries and parent-child supervision to work accurately without leaking dead or abandoned child fibers.

Acceptance Criteria:

1. WHEN `isAlive()` is called on a `FiberRuntime` THEN it SHALL return `this._exitValue === null`.
2. WHEN `isDone()` is called on a `FiberRuntime` THEN it SHALL return `this._exitValue !== null`.
3. WHEN `addChild(child)` is called AND `child.isAlive()` is `false` THEN `FiberRuntime` SHALL do nothing.
4. WHEN `addChild(child)` is called AND `child.isAlive()` is `true` AND `this.isAlive()` is `true` THEN `FiberRuntime` SHALL add `child` to `this._children`, AND IF `this.shouldInterrupt()` is `true` THEN `FiberRuntime` SHALL call `child.tellInterrupt(this.getInterruptedCause())`.
5. WHEN `addChild(child)` is called AND `child.isAlive()` is `true` AND `this.isAlive()` is `false` THEN `FiberRuntime` SHALL call `child.tellInterrupt(this._isInterrupted ? this.getInterruptedCause() : Cause.interrupt(this.id))` without retaining `child`.
6. WHEN `addChildren(children)` is called THEN it SHALL delegate to `addChild()` for every child in `children`, keeping liveness and interruption rules in one implementation.
7. WHEN `childrenChunk()`, `sendInterruptSignalToAllChildren()`, or `interruptAllChildren()` inspects `_children` THEN it SHALL skip any child where `child.isAlive()` is `false`, AND `interruptAllChildren()` SHALL return `null` without creating a `WhileLoop` if no live child remains.
8. WHEN multiple `IterableWeakSet` instances are created THEN all instances SHALL share a single static `FinalizationRegistry` instead of allocating one registry per instance.

Edge Cases:

- When a parent exits without interruption (for example, normal completion or failure) and a child is added afterward, `getInterruptedCause()` may be `Cause.empty()`. If the parent is already dead, `addChild` and `addChildren` must interrupt the child with `Cause.interrupt(this.id)` when `getInterruptedCause().isEmpty` (or `getInterruptedCause()` when non-empty) so the child still terminates.

### R4: RuntimeFlags.Patch Bitmasking and Adjacent Uninterruptible Boundaries

User Story: As a library consumer, I want `RuntimeFlags.Patch` operations and nested uninterruptible regions to preserve flag values accurately and prevent interruption leaks at region boundaries.

Acceptance Criteria:

1. WHEN `makeRuntimeFlagsPatch(active, enabled)` creates a patch THEN it SHALL mask `active` to 16 bits (`active & 0xffff`) and combine the upper 16 bits with bitwise OR (`(active & 0xffff) | (((enabled & active) & 0xffff) << 16)`).
2. WHEN `active(patch)` or `enabled(patch)` extracts bits from a `RuntimeFlags.Patch` THEN it SHALL mask the result with `0xffff`.
3. WHEN `exclude(patch, flag)` removes a flag from a patch THEN all other active and enabled flags SHALL remain unchanged with no bit overflow into the upper 16 bits.
4. WHEN `runLoop` unwinds an `IOTag.UpdateRuntimeFlags` frame in `SucceedNow`, `Sync`, or `Fail` AND the patch equals `enableInterruption` AND `stackIndex > 0` AND `_stack[stackIndex - 1]` is an `IOTag.UpdateRuntimeFlags` frame whose patch equals `disableInterruption` THEN `runLoop` SHALL ignore that `enableInterruption` patch so interruption cannot fire in the gap between adjacent uninterruptible regions.

Edge Cases:

- `inheritAll` calls `diff(...).exclude(RuntimeFlag.WindDown).exclude(RuntimeFlag.Interruption)`. Excluding both flags must leave all other inherited flags intact.
- `ignoreFlagsUpdate` must apply only during stack unwinding when `stackIndex > 0`, never for a standalone `IOTag.UpdateRuntimeFlags` op.

### R5: Asynchronous Resumption, Status Reporting, and Supervisor Lifecycle

User Story: As a library consumer, I want asynchronous effects, fiber status inspection, and fiber supervisors to report accurate state and invoke lifecycle hooks once.

Acceptance Criteria:

1. WHEN `initiateAsync()` invokes `asyncRegister(callback)` AND `callback` is called synchronously before `asyncRegister` returns `undefined` or `null` THEN `runLoop` SHALL resume immediately with the pending effect, SHALL clear `_asyncContWith = null` and `_blockingOn = null`, and SHALL NOT suspend.
2. WHEN `initiateAsync()` suspends (`_nextEffect === null`) THEN `runLoop` SHALL set `_blockingOn = op.i1()` and return `null`.
3. WHEN `getStatus()` is called THEN it SHALL return `FiberStatus.done` if `_exitValue !== null`, `FiberStatus.running(this._runtimeFlags, this._lastTrace)` if `this.running || this._scheduled || this._nextEffect !== null`, and `FiberStatus.suspended(this._runtimeFlags, this._blockingOn ?? FiberId.none, this._lastTrace)` otherwise.
4. WHEN a supervised root fiber or forked child fiber completes, including emergency termination, THEN the supervisor captured at fiber construction (the supervisor that receives `unsafeOnStart`) SHALL receive `unsafeOnEnd(exit, fiber)` exactly once after `_exitValue` is set and before existing observers are notified. Updates to `FiberRef.currentSupervisor`, including changes across suspension or yielding, SHALL affect execution hooks but SHALL NOT replace this lifecycle supervisor.
5. WHEN `unsafeOnEnd` registers a live child on the completing fiber THEN the parent SHALL already report done, and `addChild()` SHALL interrupt the child without retaining it.

Edge Cases:

- If `asyncRegister(callback)` throws a synchronous exception, `initiateAsync()` must pass `IO.failCauseNow(Cause.halt(t))` to `callback`, clear `_asyncContWith` and `_blockingOn` on immediate resumption, and handle fatal errors via `FiberRef.currentReportFatal`.
- If `asyncRegister(callback)` calls `callback` synchronously and also returns a synchronous `IO` value, `FiberRuntime` must log the error and discard the returned synchronous value, matching existing behavior.

### R6: Cooperative Yielding, Hot FiberRef Caching, and Stack Traces

User Story: As a library consumer, I want cooperative yielding to honor `RuntimeFlag.CooperativeYielding`, hot `FiberRef` reads to avoid per-op map lookups, and stack traces to reflect only active frames.

Acceptance Criteria:

1. WHEN `runLoop` evaluates operations AND `ops > this._maxFiberOps` AND `this._runtimeFlags.cooperativeYielding` is `true` THEN `runLoop` SHALL update `_lastTrace`, store `_nextEffect = op`, and return `null` to yield.
2. WHEN `this._runtimeFlags.cooperativeYielding` is `false` THEN `runLoop` SHALL NOT yield based on `ops`.
3. WHEN `getFiberRef(fiberRef)` reads a `FiberRef` THEN it SHALL perform at most one `HashMap` lookup on `this._fiberRefs.unFiberRefs`.
4. WHEN `FiberRuntime` reads `currentMaxFiberOps`, `currentScheduler`, `currentSupervisor`, or checks `isInterrupted()` during execution THEN it SHALL read cached fields on `FiberRuntime` that stay synchronized whenever `setFiberRef()`, `setFiberRefs()`, `deleteFiberRef()`, or `addInterruptedCause()` updates `_fiberRefs`. Construction and `setFiberRefs()` SHALL reuse `syncAllCachedFiberRefs()` for cache initialization, with typed field defaults rather than duplicate assignments.
5. WHEN `generateStackTrace()` walks `this._stack` THEN it SHALL start at `Math.min(stack.length, size) - 1` and iterate down to `0`, skipping any `null` or `undefined` slots.
6. WHEN `updateLastTrace(newTrace)` is called with `undefined`, `null`, or `""` THEN `FiberRuntime` SHALL keep the existing `this._lastTrace` value unchanged.

Edge Cases:

- If a user updates `FiberRef.currentMaxFiberOps`, `FiberRef.currentScheduler`, `FiberRef.currentSupervisor`, or `FiberRef.interruptedCause` through `setFiberRef()`, `setFiberRefs()`, or `deleteFiberRef()`, the corresponding cached field must immediately reflect the new value (or `fiberRef.initial` on delete).

### R7: Observer Notification Order, Fatal Error Handling, and Defect-Loop Protection

User Story: As a library consumer, I want fiber observers to fire in registration order and fatal or unrecoverable errors to terminate cleanly instead of hanging or looping forever.

Acceptance Criteria:

1. WHEN multiple observers are registered via `addObserver()` before a fiber exits THEN `setExitValue()` SHALL invoke them in FIFO registration order and clear the observer collection afterward.
2. WHEN `addObserver()` is called after a fiber has exited THEN it SHALL invoke the observer immediately with `this._exitValue`.
3. WHEN `removeObserver()` is called before a fiber exits THEN it SHALL remove the observer in O(1) time.
4. WHEN a fatal exception `t` escapes effect evaluation, asynchronous registration, a supervisor hook, or an observer THEN `FiberRuntime` SHALL invoke `this.getFiberRef(FiberRef.currentReportFatal)(t)` exactly once. Async registration SHALL rethrow fatal errors to the outer execution boundary. Completion hooks and observers SHALL report fatal errors outside the interpreter catch so the reporter's own exception is not reported again.
5. WHEN `evaluateEffect()` catches a non-fatal exception while already handling a defect AND no stack frame unwound (`!this._unwound`) THEN `FiberRuntime` SHALL stop the loop and call `endAbruptly(exit)`. Emergency termination SHALL clear interpreter state, interrupt live children, and await them with observers outside the failing interpreter before publishing the exit, calling `unsafeOnEnd` once, and notifying remaining observers.
6. WHEN emergency termination is tested THEN the test SHALL verify child interruption and waiting, one supervisor end notification, and observer notification despite non-fatal observer errors.

Edge Cases:

- If an observer registered earlier removes a later observer during `setExitValue()`, or if a single observer is registered (the common case), notification must complete without error and without allocating unnecessary intermediate lists.
- If the same observer function is registered twice, `Set` deduplicates identical function references; `awaitUnsafe` creates a fresh closure `cb` per caller so distinct awaiters are always distinct entries.

### R8: Scheduler Resilience, Event-Loop Fairness, and Runtime Initialization

User Story: As a library consumer, I want scheduled fiber tasks to recover from uncaught exceptions, avoid starving timers and I/O, and respect configured `RuntimeFlags` and `StagedScheduler` during synchronous runs.

Acceptance Criteria:

1. WHEN a task executed inside `AsyncScheduler.starveInternal()` throws an uncaught exception THEN `AsyncScheduler` SHALL still reschedule any remaining or newly queued tasks (or reset `this.running = false` if none remain) inside a `finally` block so the scheduler never deadlocks.
2. WHEN `AsyncScheduler` queues tasks THEN it SHALL store them in a plain `Array<() => void>` instead of `ListBuffer`.
3. WHEN `AsyncScheduler.starve(depth)` schedules the next batch AND `depth >= 512` THEN it SHALL yield to a macrotask via `setImmediate(() => this.starveInternal(0))` when available (falling back to `setTimeout(() => this.starveInternal(0), 0)`); otherwise it SHALL use `queueMicrotask(() => this.starveInternal(depth + 1))`.
4. WHEN `StagedScheduler.flush(shouldContinue)` runs THEN it SHALL execute queued tasks in FIFO order while `shouldContinue()` is true, stopping after at most 1,024 tasks. On root completion, budget exhaustion, an empty queue, or a task exception, its `finally` block SHALL clear the staged queue, set `this.deferred = true`, and transfer all unexecuted tasks to `defaultScheduler` in FIFO order before any subsequently scheduled task.
5. WHEN `Runtime.makeFiber()` or `Runtime.unsafeRunOrFork()` creates a `FiberRuntime` THEN it SHALL pass `this.runtimeFlags` instead of hardcoded flags.
6. WHEN `Runtime.unsafeRunOrFork()` creates its `StagedScheduler` THEN it SHALL install that scheduler in `FiberRef.currentScheduler` on `fiberRefs` before constructing and starting the fiber, then call `scheduler.flush(() => !fiber.isDone())`, so finite synchronous yields and joined forks can finish within the task budget without draining detached work after root completion.
7. WHEN the staged task budget is exhausted before the root completes THEN `Runtime.unsafeRunOrFork()` SHALL return `Left(fiber)` and execution SHALL continue on `defaultScheduler`. A suspended root with a continuously runnable daemon SHALL NOT keep the synchronous call draining indefinitely; `unsafeRun()` SHALL retain its existing async-boundary error behavior for a `Left` result.

Edge Cases:

- If a task throws in `AsyncScheduler.starveInternal()` while other tasks remain in the current batch `toRun`, those remaining tasks in `toRun` must be preserved and run on the next scheduled turn rather than being silently dropped.
- The staged budget bounds scheduled task invocations, not the execution time of one task; ordinary interpreter cooperative yielding remains responsible for bounding a fiber's work. The 1,024-task bound is internal, not a public configuration option.

### R9: Race Combinator Simplification and Compatibility

User Story: As a maintainer, I want `raceFibersWith` to avoid unnecessary atomic wrappers in single-threaded JavaScript while preserving exact race semantics.

Acceptance Criteria:

1. WHEN `raceFibersWith` tracks whether a racing fiber has already won THEN it SHALL use a plain `boolean` variable instead of `new AtomicBoolean(true)`.
2. WHEN either fiber finishes first THEN `raceFibersWith` SHALL invoke the winning continuation exactly once and ignore the losing fiber's completion.

## Non-Functional Requirements

- Performance: `FiberRuntime` must avoid per-op `HashMap` lookups, per-op queue polling, per-`flatMap` `Exit` allocations, per-fiber `LinkedQueue` allocations, and per-fiber `FinalizationRegistry` allocations.
- Validation: `pnpm build`, `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`, and `CI=1 pnpm --filter @fncts/io test run` must pass with zero new type or lint errors.

## Out of Scope

- Replacing `IterableWeakSet` with a strong `Set` for `_children`.
- Rewriting `LinkedQueue` or `MutableQueue` for other consumers (`Queue`, `Hub`).
- Implementing `RuntimeFlag.CurrentFiber` thread-local tracking or `RuntimeFlag.RuntimeMetrics`.
- Adding new public `IO` or `Fiber` combinators.
