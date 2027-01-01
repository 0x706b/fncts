# Design Document: FiberRuntime Refactor

## Overview

This design replaces the multi-threaded actor-mailbox execution model in `FiberRuntime` with a direct single-threaded JavaScript runtime, converts `runLoop` to a flat iterative loop, caches hot `FiberRef` values on the fiber, fixes all identified correctness bugs across `FiberRuntime`, `RuntimeFlags.Patch`, `IO/runtime`, `FiberScope`, and `Scheduler`, and adds upstream ZIO 2.x safety hardening.

## Architecture

### System Overview

In JavaScript, fibers execute cooperatively on one thread. While a fiber runs inside `runLoop`, no other fiber executes concurrently. Cross-fiber operations (`addChild`, `addChildren`, `tellInterrupt`) therefore mutate target fiber state directly and synchronously. Asynchronous resumptions (from `startFork`, `startConcurrently`, `resume`, `Async` callbacks, `YieldNow`, and cooperative yielding) store the next effect in a single `_nextEffect` slot and schedule `this.run()` on the fiber's cached `Scheduler`.

```mermaid
flowchart TD
    Caller["Caller (Runtime / Fork / Async Callback / FiberScope)"]
    Caller -->|"start(io) sync"| Eval["evaluateEffect(effect)"]
    Caller -->|"startFork / resume / callback"| Sched["scheduleResume(effect)"]
    Caller -->|"addChild / addChildren"| Children["Direct child registration + liveness check"]
    Caller -->|"tellInterrupt(cause)"| Interrupt["Direct interrupt + wake _asyncContWith"]
    Sched -->|"!running && !scheduled"| Scheduler["Cached Scheduler (AsyncScheduler / StagedScheduler)"]
    Scheduler -->|"run()"| Eval
    Eval --> Loop["Flat Iterative runLoop(effect)"]
    Loop -->|"YieldNow / ops > _maxFiberOps"| Yield["Set _nextEffect, return null"]
    Loop -->|"Async suspend"| Suspend["Set _blockingOn, return null"]
    Loop -->|"Exit"| WindDown["WindDown + interruptAllChildren + setExitValue"]
```

### Key Architectural Decisions

#### Decision 1: Direct Single-Threaded Control Instead of `inbox` and `FiberMessage`

Context: `FiberRuntime` currently allocates a `LinkedQueue<FiberMessage>` (with two dummy nodes) per fiber, polls `drainQueueWhileRunning` on every IO op, and routes `addChild`, `addChildren`, and `InterruptSignal` through `FiberMessage` closures.

Options Considered:

1. Remove `inbox` and `FiberMessage`, using direct synchronous methods plus `_nextEffect`, `_scheduled`, and `_pendingInterrupt` flags.
2. Keep `FiberMessage` and `tell()` as a thin compatibility wrapper around direct methods.
3. Keep `inbox` and only fix `LinkedQueue` memory leaks.

Decision: Option 1 (approved by user).

Rationale: No file outside `FiberRuntime.ts` uses `FiberMessage` (`FiberScope/definition.ts` has only an unused import). Removing `inbox` and `FiberMessage` eliminates per-fiber queue allocations, per-op dequeue checks, and scheduler round-trips for child registration and interruption.

#### Decision 2: Flat Iterative `runLoop`

Context: `OnSuccess`, `OnSuccessAndFailure`, `UpdateRuntimeFlagsWithin`, and `WhileLoop` currently both push onto `_stack` and call `this.runLoop(...)` recursively, allocating throwaway `Exit` objects on every `flatMap`, breaking `ops` accounting across nested calls, and forcing async trampolining at depth 300.

Decision: Make `runLoop` completely iterative (matching current upstream ZIO 2.x for `OnSuccess`, `OnSuccessAndFailure`, and `UpdateRuntimeFlagsWithin`, and extending the iterative model to `WhileLoop`).

Rationale: Eliminates per-`flatMap` `Exit` allocations, removes `MAX_DEPTH_BEFORE_TRAMPOLINE`, makes `ops` exact, and fixes `WhileLoop` suspension uniformly through stack unwinding.

#### Decision 3: Shared Static `FinalizationRegistry` in `IterableWeakSet`

Context: `_children` uses `IterableWeakSet` so unstarted or abandoned child fibers can be garbage collected, but each `IterableWeakSet` allocates its own `FinalizationRegistry`.

Decision: Keep `IterableWeakSet` for `_children` (approved by user), move `finalizationGroup` to a single `private static readonly` registry on `IterableWeakSet`, and filter `child.isAlive()` when iterating children in `FiberRuntime`.

Rationale: Preserves weak GC semantics for unstarted fibers while eliminating per-fiber `FinalizationRegistry` allocations and avoiding work on already-exited children.

### Upstream ZIO comparison

Source inspection of ZIO v2.1.28 and v2.2.0 informs three review fixes:

- ZIO's [`Runtime.runOrFork`](https://github.com/zio/zio/blob/v2.2.0/core/shared/src/main/scala/zio/Runtime.scala#L210-L233) starts the root directly; independently scheduled forked fibers are not drained by a staged scheduler. fncts retains synchronous yield/join support, but stops staged flushing at root completion and after 1,024 tasks.
- ZIO captures the supervisor at each evaluation entry, not once for the full fiber lifetime, and does not directly notify it in emergency termination. fncts deliberately provides the stronger R5.4 guarantee: the startup supervisor receives one end notification despite supervisor changes or emergency exit.
- ZIO's [`WhileLoop` dispatch](https://github.com/zio/zio/blob/v2.2.0/core/shared/src/main/scala/zio/internal/FiberRuntime.scala#L1349-L1375) finishes with `Exit.unit` and returns through its interrupt-processing dispatch boundary. fncts preserves this checkpoint with `IO.unit` without restoring recursion or the mailbox.

## Components and Interfaces

### 1. `FiberRuntime<E, A>` (`packages/io/src/Fiber/FiberRuntime.ts`)

Covers Requirements: R1, R2, R3, R4, R5, R6, R7.

#### State Fields

- `_asyncContWith: ((_: IO<any, any, any>) => any) | null = null`
- `_blockingOn: FiberId | null = null`
- `_children: IterableWeakSet<FiberRuntime<any, any>> | null = null`
- `_currentScheduler: Scheduler` (cached from `FiberRef.currentScheduler`)
- `_currentSupervisor: Supervisor<any>` (cached from `FiberRef.currentSupervisor`)
- `_exitValue: Exit<E, A> | null = null`
- `_fiberRefs: FiberRefs`
- `_forksSinceYield = 0`
- `_isInterrupted: boolean` (cached from `!interruptedCause.isEmpty`)
- `_lastTrace: string | undefined` (initialized from `fiberId.location`)
- `readonly _lifecycleSupervisor: Supervisor<any>` (captured once after construction initializes the hot caches)
- `_maxFiberOps: number` (cached from `FiberRef.currentMaxFiberOps`)
- `_nextEffect: IO.Concrete | null = null`
- `_observers: Set<(_: Exit<E, A>) => void> | null = null`
- `_pendingInterrupt = false`
- `_runtimeFlags: RuntimeFlags`
- `_scheduled = false`
- `_stack: Array<Continuation> | null = null`
- `_stackSize = 0`
- `_unwound = false`
- `running = false`

#### Hot `FiberRef` Caching

In `constructor`, assign `_fiberRefs = fiberRefs0` and call `syncAllCachedFiberRefs()` to initialize all four caches through the same path as `setFiberRefs()`. Give cached fields typed defaults for strict initialization; do not duplicate the cache assignments or weaken type checking.

Fix `getFiberRef<A>(fiberRef: FiberRef<A>): A` to perform a single lookup:

```ts
getFiberRef<A>(fiberRef: FiberRef<A>): A {
  const stack = this._fiberRefs.unFiberRefs.unsafeGet(fiberRef);
  return stack !== undefined ? (stack.head[1] as A) : fiberRef.initial;
}
```

Add `private syncCachedFiberRef(fiberRef: FiberRef<any>, value: any): void` called from `setFiberRef` and `deleteFiberRef` (with `fiberRef.initial`), and `private syncAllCachedFiberRefs(): void` called from `setFiberRefs`:

- `FiberRef.currentMaxFiberOps` updates `_maxFiberOps`.
- `FiberRef.currentScheduler` updates `_currentScheduler`.
- `FiberRef.currentSupervisor` updates `_currentSupervisor`.
- `FiberRef.interruptedCause` updates `_isInterrupted = !(value as Cause<never>).isEmpty`.

`getSupervisor()` returns `this._currentSupervisor`. `isInterrupted()` returns `this._isInterrupted`.

#### Direct Control and Resumption State Machine

1. `private scheduleResume(effect: IO.Concrete): void`:
   - Sets `this._nextEffect = effect`.
   - If `!this.running && !this._scheduled`, sets `this._scheduled = true` and calls `this._currentScheduler.scheduleTask(() => this.run())`.
2. `private run(): void`:
   - Sets `this._scheduled = false`.
   - Reads `const next = this._nextEffect`. If `next === null`, returns.
   - Sets `this._nextEffect = null` and `this.running = true`.
   - Inside `try`, calls `this.evaluateEffect(next)`.
   - Inside `finally`, sets `this.running = false`. If `this._nextEffect !== null && !this._scheduled`, sets `this._scheduled = true` and calls `this._currentScheduler.scheduleTask(() => this.run())`.
3. `start<R>(effect: IO<R, E, A>): Exit<E, A> | null`:
   - If `!this.running`, sets `this.running = true`, runs `result = this.evaluateEffect(IO.concrete(effect))` in `try`, and in `finally` sets `this.running = false` and schedules `this.run()` if `this._nextEffect !== null && !this._scheduled`.
   - If `this.running`, calls `this.scheduleResume(IO.concrete(effect))`.
4. `startFork`, `startConcurrently`, `resume`: call `this.scheduleResume(IO.concrete(effect))`.
5. `startSuspended()`: creates a one-shot callback guarded by `alreadyCalled` that calls `this.scheduleResume(IO.concrete(io))`, stores it in `this._asyncContWith`, and returns it.
6. `tellInterrupt(cause: Cause<never>): void`:
   - Walks live fibers with an explicit work list, starting with this fiber and the supplied cause. No descendant traversal calls `tellInterrupt` recursively.
   - For each live fiber, calls `addInterruptedCause(cause)` and records live children on the work list with `Cause.interrupt(fiber.id)`.
   - If that fiber is running, sets its `_pendingInterrupt = true`.
   - Takes and clears its `_asyncContWith`, then invokes the callback with `IO.failCauseNow(fiber.getInterruptedCause())` if present.
7. `interruptAs(fiberId, __tsplusTrace)` and `interruptAsFork(fiberId, __tsplusTrace)`: call `this.tellInterrupt(cause)` directly.

#### Liveness and Children Management

- `isAlive(): boolean`: returns `this._exitValue === null`.
- `isDone(): boolean`: returns `this._exitValue !== null`.
- `private getParentInterruptCause(): Cause<never>`: returns `this._isInterrupted ? this.getInterruptedCause() : Cause.interrupt(this.id)`.
- `addChild(child)`:
  - If `!child.isAlive()`, returns.
  - If `this.isAlive()`, adds `child` to `this.getChildren()`. If `this.shouldInterrupt()`, calls `child.tellInterrupt(this.getInterruptedCause())`.
  - Else (`!this.isAlive()`), calls `child.tellInterrupt(this.getParentInterruptCause())`.
- `addChildren(children)`: loops over `children` and calls `this.addChild(child)`, keeping the registration rules in one place.
- `childrenChunk(children)`: skips entries where `child === null || !child.isAlive()`.
- `sendInterruptSignalToAllChildren()`: iterates `this._children` once (without calling `.size` first), interrupts only entries where `child !== null && child.isAlive()`, and returns `true` if at least one live child was interrupted.
- `interruptAllChildren()`: signals live children, then iterates a `childrenChunk()` snapshot to await them. Keep `_children` until no live children remain, so emergency cleanup can still find children if the interpreter fails during the wait. Only construct the `WhileLoop` when a live child remains; otherwise clear `_children` and return `null`.

#### Observers (FIFO, O(1) Add and Remove)

- `addObserver(observer)`: if `this._exitValue !== null`, invokes `observer(this._exitValue)`. Otherwise lazily creates `this._observers = new Set()` if `null` and calls `this._observers.add(observer)`.
- `removeObserver(observer)`: if `this._observers !== null`, calls `this._observers.delete(observer)`.
- `setExitValue(exit)`: sets `this._exitValue = exit` before calling `_lifecycleSupervisor.unsafeOnEnd(exit, this)` once. This is the construction-time supervisor that receives `unsafeOnStart`; mutable `_currentSupervisor` remains responsible for execution hooks only, including after resumption. A child registered by the hook therefore sees a completed parent and is interrupted rather than retained. Then takes `const observers = this._observers; this._observers = null` and invokes them in FIFO insertion order. Run this completion path outside the interpreter catch. Catch non-fatal hook and observer errors, and report fatal errors directly here so the reporter's own exception is not reported again.

#### Flat Iterative `runLoop(effect: IO.Concrete): Exit<any, any> | null`

Remove parameters `minStackIndex`, `startStackIndex`, `currentDepth`, and `currentOps`. Local variables: `let op: IO.Concrete | null = effect`, `let ops = 0`, `let stackIndex = this._stackSize`.

At the top of `while (true)`:

1. If `this._pendingInterrupt`: set `this._pendingInterrupt = false`. If `this.isInterruptible()`, call `this.updateLastTrace(op.trace)` and set `op = IO.concrete(IO.failCauseNow(this.getInterruptedCause()))`.
2. If `(this._runtimeFlags & RuntimeFlag.OpSupervision) !== 0`: call `this._currentSupervisor.unsafeOnEffect(this, op)`.
3. Increment `ops += 1`.
4. If `ops > this._maxFiberOps && this._runtimeFlags.cooperativeYielding`: call `this.updateLastTrace(op.trace)`, set `this._nextEffect = op`, and `return null`.

Dispatch on `op._ioOpCode`:

- `IOTag.SucceedNow` and `IOTag.Sync`:
  - Obtain `value` (`op.i0` for `SucceedNow`; `this.updateLastTrace(op.trace); op.i0()` for `Sync`). Before accepting the result or unwinding success continuations, check `_pendingInterrupt` and interruptibility. If interruption is effective, continue with the interrupt failure instead of success. Uninterruptible regions still defer interruption. Otherwise unwind success continuations.
  - Unwind loop: `while (op === null && stackIndex > 0)`:
    - Peek/pop `continuation = this._stack[stackIndex - 1]`.
    - If `continuation._ioOpCode === IOTag.WhileLoop`:
      - Call `continuation.i2(value)` (`process(value)`).
      - If `continuation.i0()` (`check()`) is `true`: leave `continuation` on the stack (do not pop) and set `op = IO.concrete(continuation.i1())` (`body()`).
      - Else: pop the frame (`stackIndex -= 1; this.popStackFrame(stackIndex)`) and set `op = IO.concrete(IO.unit)`. Return to the outer dispatch loop before unwinding further success frames, so pending interruption from the final `process()` or `check()` is checked.
    - Else: pop the frame (`stackIndex -= 1; this.popStackFrame(stackIndex)`):
      - `IOTag.OnSuccess`: `op = IO.concrete(continuation.i1(value))`.
      - `IOTag.OnSuccessAndFailure`: `op = IO.concrete(continuation.i2(value))`.
      - `IOTag.UpdateRuntimeFlags`: if `!this.ignoreFlagsUpdate(continuation.i0, stackIndex)`, `op = this.patchRuntimeFlags(continuation.i0, null, null)`.
  - If `op === null`, `return Exit.succeed(value)`.
- `IOTag.OnSuccess`:
  - `this.updateLastTrace(op.trace)`.
  - `const first = op.i0`.
  - If `first === IO.unit`: `op = IO.concrete(op.i1(undefined))`.
  - Else if `first._ioOpCode === IOTag.Sync`: update its trace and evaluate `first.i0()`. Check for effective pending interruption before invoking `op.i1(value)`; if interrupted, continue with the interrupt failure without invoking the success continuation.
  - Else: `stackIndex = this.pushStackFrame(op, stackIndex); op = first`.
- `IOTag.OnSuccessAndFailure`:
  - `this.updateLastTrace(op.trace)`.
  - `stackIndex = this.pushStackFrame(op, stackIndex); op = op.i0`.
- `IOTag.UpdateRuntimeFlagsWithin`:
  - `this.updateLastTrace(op.trace)`.
  - Compute `oldRuntimeFlags = this._runtimeFlags` and `newRuntimeFlags = updateFlags.patch(oldRuntimeFlags)`.
  - If `newRuntimeFlags === oldRuntimeFlags`: `op = IO.concrete(op.i1(oldRuntimeFlags))`.
  - Else if `newRuntimeFlags.interruptible && this._isInterrupted`: `op = IO.concrete(IO.failCauseNow(this.getInterruptedCause()))`.
  - Else: `this.patchRuntimeFlagsOnly(updateFlags)`, create `k = IO.updateRuntimeFlags(newRuntimeFlags.diff(oldRuntimeFlags), trace)`, `stackIndex = this.pushStackFrame(k, stackIndex)`, and `op = IO.concrete(op.i1(oldRuntimeFlags))`.
- `IOTag.WhileLoop`:
  - `this.updateLastTrace(op.trace)`.
  - If `op.i0()` (`check()`) is `true`: `stackIndex = this.pushStackFrame(op, stackIndex); op = IO.concrete(op.i1())`.
  - Else: `op = IO.concrete(IO.unit)`.
- `IOTag.Async`:
  - `this.updateLastTrace(op.trace)`.
  - `const blockingOn = op.i1`.
  - `op = this.initiateAsync(op.i0)`.
  - If `op === null`: `op = this._nextEffect; this._nextEffect = null`.
  - If `op === null`: `this._blockingOn = blockingOn(); return null`.
  - `this._asyncContWith = null; this._blockingOn = null`.
  - If `this.shouldInterrupt()`: `op = IO.concrete(IO.failCauseNow(this.getInterruptedCause()))`.
- `IOTag.Fail`:
  - `let cause = op.i0(); op = null`.
  - If `stackIndex > 0`, set `this._unwound = true`.
  - Unwind loop `while (op === null && stackIndex > 0)`:
    - `stackIndex -= 1; const continuation = this._stack[stackIndex]; this.popStackFrame(stackIndex)`.
    - `IOTag.OnSuccessAndFailure`: if `this.shouldInterrupt()`, `cause = cause.stripFailures`; else `op = IO.concrete(continuation.i1(cause))`.
    - `IOTag.UpdateRuntimeFlags`: if `!this.ignoreFlagsUpdate(continuation.i0, stackIndex)`, `op = this.patchRuntimeFlags(continuation.i0, cause, null)`.
    - `IOTag.OnSuccess` and `IOTag.WhileLoop`: skipped during failure unwinding.
  - If `op === null`, `return Exit.failCause(cause)`.
- `IOTag.YieldNow`:
  - `this.updateLastTrace(op.trace); this._nextEffect = IO.concrete(IO.unit); return null`.
- `IOTag.Stateful`, `IOTag.UpdateRuntimeFlags`, `IOTag.Commit`, `IOTag.External`, `null`: unchanged behavior (using `IO.concrete`).

#### `ignoreFlagsUpdate(patch: RuntimeFlags.Patch, stackIndex: number): boolean`

```ts
private ignoreFlagsUpdate(patch: RuntimeFlags.Patch, stackIndex: number): boolean {
  if (patch === enableInterruption && stackIndex > 0) {
    const next = this._stack![stackIndex - 1];
    return next !== undefined && next._ioOpCode === IOTag.UpdateRuntimeFlags && next.i0 === disableInterruption;
  }
  return false;
}
```

#### `initiateAsync`

For uninterruptible async operations, leave `this._asyncContWith = null` instead of allocating `() => void 0`. If `asyncRegister(callback)` throws `t`: if `this.isFatal(t)`, rethrow it to the outer execution boundary without reporting it here; otherwise call `callback(IO.failCauseNow(Cause.halt(t)))` and return `null`.

#### `evaluateEffect(effect0: IO.Concrete): Exit<E, A> | null`

- Clears `_asyncContWith = null`, `_blockingOn = null`, `_pendingInterrupt = false`.
- Calls `this._currentSupervisor.unsafeOnResume(this)` if `this._currentSupervisor !== Supervisor.none`.
- Tracks `let isDefect = false`.
- On `exit !== null`: enables `RuntimeFlag.WindDown`, calls `interruptAllChildren()`. If `interruption === null`, sets `finalExit = exit` and `effect = null`. After leaving the loop, calls `this.setExitValue(finalExit)` outside the interpreter catch. If `interruption !== null`, sets `effect = IO.concrete(interruption.flatMap(() => IO.fromExitNow(exit), this.id.location))` and `isDefect = false`.
- In the interpreter's `catch (t)`:
  - If `this.isFatal(t)`, call `handleFatalError(t)` once. This catch is the outer reporting boundary for interpreter errors.
  - If `isDefect && !this._unwound`: create the failure exit and return `endAbruptly(exit)`. Return the exit only if emergency cleanup has already completed; otherwise return `null`.
  - Else: set `effect = IO.concrete(IO.failCauseNow(isIOError(t) ? t.cause : Cause.halt(t)))`, `isDefect = true`, `this._unwound = false`.
- The outer execution boundary reports fatal interpreter errors, including errors rethrown by async registration, exactly once through `handleFatalError(t)`. Completion runs outside the interpreter catch; `setExitValue()` handles fatal supervisor and observer errors directly. The reporter's own exception must not pass through another reporting catch.
- `private handleFatalError(t: unknown): never`: calls `this.getFiberRef(FiberRef.currentReportFatal)(t)`.
- `private endAbruptly(exit: Exit<E, A>)`: clears the stack and pending execution state, interrupts all live children, and waits for them with direct observer callbacks outside the interpreter. Keep the parent alive until every child has exited, then call `setExitValue(exit)` once. This path must not run another effect through the supervisor or interpreter that caused the repeated defect.

#### `generateStackTrace()`, `updateLastTrace()`, and `getStatus()`

- `generateStackTrace()`: `for (let i = Math.min(stack.length, size) - 1; i >= 0; i--)`.
- `updateLastTrace(newTrace?: string)`: `if (newTrace != null && newTrace !== "" && this._lastTrace !== newTrace) { this._lastTrace = newTrace; }`.
- `getStatus()`: returns `FiberStatus.done` when `this._exitValue !== null`, `FiberStatus.running(this._runtimeFlags, this._lastTrace)` when `this.running || this._scheduled || this._nextEffect !== null`, and `FiberStatus.suspended(this._runtimeFlags, this._blockingOn ?? FiberId.none, this._lastTrace)` otherwise. Returning `Running` while `_scheduled` or `_nextEffect !== null` ensures freshly forked and yielded fibers are not reported as `Suspended` before they park on an async boundary.

### 2. `RuntimeFlags/Patch.ts` (`packages/io/src/RuntimeFlags/Patch.ts`)

Covers Requirement: R4.

- Change `base` from `0xffffffff | 0` to `0xffff`.
- Change `makeRuntimeFlagsPatch`:
  ```ts
  export function makeRuntimeFlagsPatch(
    active: number,
    enabled: number,
  ): RuntimeFlags.Patch {
    return ((active & 0xffff) |
      ((enabled & active & 0xffff) << 16)) as RuntimeFlags.Patch;
  }
  ```
- Export `enableInterruption = RuntimeFlags.enable(RuntimeFlag.Interruption)` and `disableInterruption = RuntimeFlags.disable(RuntimeFlag.Interruption)` for zero-allocation comparison in `ignoreFlagsUpdate`.

### 3. `internal/Scheduler.ts` (`packages/io/src/internal/Scheduler.ts`)

Covers Requirement: R8.

- `AsyncScheduler`:
  - Replace `ListBuffer<() => void>` with `private tasks: Array<() => void> = []`.
  - Lower microtask starvation limit from `2048` to `512` and yield to a macrotask via `setImmediate` when available (falling back to `setTimeout(..., 0)`).
  - In `starveInternal(depth: number)`:
    ```ts
    private starveInternal(depth: number) {
      const toRun = this.tasks;
      this.tasks  = [];
      let i       = 0;
      try {
        for (; i < toRun.length; i++) {
          toRun[i]!();
        }
      } finally {
        if (i + 1 < toRun.length) {
          this.tasks = toRun.slice(i + 1).concat(this.tasks);
        }
        if (this.tasks.length === 0) {
          this.running = false;
        } else {
          this.starve(depth);
        }
      }
    }
    ```
    Notice that if `toRun[i]!()` throws, `i` stopped at the throwing task, so `toRun.slice(i + 1)` preserves every remaining unexecuted task in the batch ahead of any newly queued tasks, and `this.starve(depth)` reschedules them so the scheduler never deadlocks.
- `StagedScheduler`:
  - Replace `ListBuffer` with `Array<() => void>` (with a FIFO index pointer so `flush()` is O(1) per task without `Array.shift()`).
  - `flush(shouldContinue: () => boolean = () => true)` runs while queued tasks remain, fewer than 1,024 tasks have run, and `shouldContinue()` is true. The internal 1,024-task limit allows short yield/join sequences to complete synchronously but prevents runnable daemon work from monopolizing a call whose root is suspended. It counts tasks, not elapsed time or effect operations; interpreter cooperative yielding still bounds each fiber task.
  - In `finally`, retain the unexecuted FIFO suffix, clear `this.tasks`, set `this.deferred = true`, and schedule that suffix on `defaultScheduler`. Apply this on completion, budget exhaustion, empty queue, and task exceptions. Later tasks go directly to `defaultScheduler` behind that suffix.
  - In `unsafeRunOrFork`, call `scheduler.flush(() => !fiber.isDone())`. A completed root returns `Right(exit)` without running queued daemons. An unfinished root returns `Left(fiber)` after the queue empties or the budget is exhausted; remaining execution is asynchronous. `unsafeRun` keeps its existing async-boundary error for `Left`.

### 4. `IO/runtime.ts`, `IO/api/fork.ts`, `IO/api/raceWith.ts`, `FiberScope/definition.ts`, `Fiber.ts`

Covers Requirements: R2, R3, R5, R8, R9.

- `IO/runtime.ts`:
  - Pass `this.runtimeFlags` to `new FiberRuntime(...)` in both `makeFiber` and `unsafeRunOrFork`.
  - In `unsafeRunOrFork`, install `scheduler` in `fiberRefs`:
    `const fiberRefs = this.fiberRefs.updateAs(fiberId, FiberRef.currentEnvironment, this.environment).updateAs(fiberId, FiberRef.currentScheduler, scheduler);`
  - Remove `fiber.addObserver((exit) => supervisor.unsafeOnEnd(exit, fiber))` from both `makeFiber` and `unsafeRunOrFork` (because `FiberRuntime.setExitValue` calls the captured lifecycle supervisor on both normal and emergency exit).
- `IO/api/fork.ts`:
  - Remove `childFiber.addObserver((exit) => supervisor.unsafeOnEnd(exit, childFiber))` from `unsafeMakeChildFiber`.
- `IO/api/raceWith.ts`:
  - Replace `const raceIndicator = new AtomicBoolean(true)` with `let active = true` and `if (active) { active = false; cb(cont(winner, loser)); }`, removing the `AtomicBoolean` import.
- `FiberScope/definition.ts`:
  - Remove unused `import { FiberMessage } from "@fncts/io/Fiber"`.
  - In `Local.unsafeAdd`: call `parent.addChild(child)` directly (no `currentFiber === parent` branch needed).
  - In `Local.unsafeAddAll`: call `parent.addChildren(children)` directly.
- Delete `packages/io/src/Fiber/FiberMessage.ts` and remove its export from `packages/io/src/Fiber.ts`.

### 5. `IterableWeakSet` (`packages/base/src/collection/weak/IterableWeakSet.ts`)

Covers Requirement: R3.

- Replace the per-instance `private finalizationGroup = new FinalizationRegistry(...)` with a single `private static readonly finalizationGroup = new FinalizationRegistry<{ ref: WeakRef<any>; set: Set<WeakRef<any>> }>(IterableWeakSet.cleanup)`.
- Update `add()`, `delete()`, and `clear()` to call `IterableWeakSet.finalizationGroup`.

## Error Handling

| Scenario                                                              | Behavior                                                                                                                                                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Synchronous exception in `Sync`, `OnSuccess`, `WhileLoop`, `Stateful` | Caught in `evaluateEffect`. If `isFatal(t)`, calls `FiberRef.currentReportFatal`. Otherwise converts to `Cause.halt(t)` (or `t.cause` if `isIOError(t)`) and unwinds stack.                                  |
| Defect throws again before any stack frame unwinds                    | `endAbruptly(exit)` stops the interpreter, interrupts and waits for live children through observers, then marks the parent done, calls the end hook once, and notifies observers.                            |
| Exception in `asyncRegister(callback)`                                | Fatal errors are rethrown and reported once at the outer execution boundary. Non-fatal errors invoke `callback(IO.failCauseNow(Cause.halt(t)))` and resume immediately without leaving `_asyncContWith` set. |
| Uncaught exception in `AsyncScheduler` task                           | `finally` preserves remaining tasks in `toRun`, reschedules via `starve(depth)` or clears `running = false`, preventing scheduler deadlock.                                                                  |
| Uncaught exception in `StagedScheduler.flush()`                       | `finally` sets `this.deferred = true` so later tasks fall through to `defaultScheduler`.                                                                                                                     |
| Non-fatal exception in an observer during `endAbruptly`               | Caught per observer so remaining observers still run.                                                                                                                                                        |

## Testing Strategy

Add focused tests in `packages/io/test/` (a new `fiberRuntime.test.ts` or additions to `io.test.ts`) and `packages/base/test/`:

1. `WhileLoop` with `IO.async` and `IO.yieldNow` body, plus parent exiting with 3+ async children (R1).
2. Deep chain of 2,500+ `flatMap` calls to verify flat iterative `runLoop` does not overflow the JS call stack (R1).
3. Direct `FiberRuntime.isAlive()`, `isDone()`, `addChild()`, and `addChildren()` on live, interrupted, and completed parents (R2, R3).
4. `RuntimeFlags.Patch` unit tests for `diff`, `exclude`, `patch`, and `Fiber.inheritAll` across multiple flags (R4).
5. `ignoreFlagsUpdate` test interrupting inside `IO.uninterruptibleMask(restore => restore(IO.uninterruptible(...)))` (R4).
6. Synchronous `IO.async` callback test checking `fiber.status` is `Running` (R5).
7. Supervisor counting test verifying `unsafeOnEnd` runs once for root and forked fibers (R5).
8. Cooperative yielding test with `RuntimeFlag.CooperativeYielding` enabled vs disabled, plus dynamic `FiberRef.currentMaxFiberOps` update (R6).
9. `generateStackTrace()` after popping frames below index 128 and `updateLastTrace(undefined)` preservation (R6).
10. FIFO observer notification order, `removeObserver`, `FiberRef.currentReportFatal` invocation for fatal errors, and `endAbruptly()` defect-loop termination (for example, enabling `RuntimeFlag.OpSupervision` with a supervisor whose `unsafeOnEffect` throws a non-fatal error, verifying the fiber exits with failure and resolves `fiber.await`) (R7).
11. `AsyncScheduler` recovery after a throwing task and `Runtime.unsafeRun` / `unsafeRunOrFork` with `IO.yieldNow` and `IO.fork` (R8).
12. `raceWith` winner-takes-once regression test (R9) and `IterableWeakSet` basic add/delete/iterate test in `@fncts/base` (R3).
13. Interrupt a chain of 10,000 live child fibers without stack overflow, and verify the deepest child receives interruption (R2).
14. Self-interruption in terminal `Sync` and fused `Sync`/`OnSuccess` must fail without running the success continuation; retain an uninterruptible-region check (R1, R2).
15. Emergency termination with a live asynchronous child must interrupt and await it, invoke the supervisor end hook once, and notify observers despite a non-fatal observer error (R1, R5, R7).
16. Register a child inside `unsafeOnEnd` and verify that the parent is already done and interrupts the child without retaining it (R3, R5).
17. A fatal error in async registration must invoke the configured reporter exactly once, even when that reporter throws (R7).

Validation commands:

- `pnpm build`
- `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
- `CI=1 pnpm --filter @fncts/io test run`
