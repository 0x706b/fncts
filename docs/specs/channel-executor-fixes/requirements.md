# Requirements Document: ChannelExecutor Fixes

## Overview

`ChannelExecutor` in `packages/io/src/Channel/internal/ChannelExecutor.ts` interprets `Channel` and `Stream` pipelines for `@fncts/io`. A review against ZIO 2's `ChannelExecutor` (recorded in `docs/reviews/channel-executor.md`) found eleven correctness bugs, one hot-path performance defect, duplicated code, and zero automated tests.

This specification defines the requirements to fix those defects, keep `ChannelExecutor` aligned with ZIO 2 semantics, and add automated tests in `packages/io/test/channel.test.ts`.

## User Roles

- Library user: a developer who builds and runs `Channel` or `Stream` pipelines with `@fncts/io` and relies on resource safety, accurate error propagation, and bounded stack usage.
- Maintainer: a developer who modifies `ChannelExecutor` and needs automated tests and minimal duplication to avoid regressions.

## Requirements

### R1: Bridged channel execution

User Story: As a library user, I want `Channel.embedInput` (`ChannelTag.Bridge`) to run the wrapped channel with or without an upstream pipe, so that bridged channels deliver elements and terminate instead of hanging.

Acceptance Criteria:
1. WHEN `ChannelExecutor.run` encounters a `ChannelTag.Bridge` node AND `this.input` is `null` THEN the executor SHALL set `this.currentChannel` to `currentChannel.i1` and continue running the wrapped channel.
2. WHEN `ChannelExecutor.run` encounters a `ChannelTag.Bridge` node AND `this.input` is not `null` THEN the executor SHALL set `this.currentChannel` to `currentChannel.i1`, clear `this.input`, fork the upstream drainer, register the restore-pipe finalizer, and run the wrapped channel on the next step.

Edge Cases:
- Upstream ends immediately with `Done` before emitting any element: the drainer completes `AsyncInputProducer.done` and the wrapped channel finishes without hanging.
- Upstream fails with a cause: the drainer forwards the cause to `AsyncInputProducer.error` and the wrapped channel receives the failure.

### R2: Upstream effect failure handling in `readUpstream`

User Story: As a library user, I want upstream effect failures inside `readUpstream` to transition downstream once and forward cleanup failures, so that upstream executors are never polled again after failing.

Acceptance Criteria:
1. WHEN `readUpstream` runs `current.onEffect(state.io)` AND the effect succeeds THEN `readUpstream` SHALL push `current` back onto `readStack` and continue with `read()`.
2. WHEN `readUpstream` runs `current.onEffect(state.io)` AND the effect fails with `cause` THEN `readUpstream` SHALL NOT push `current` back onto `readStack` and SHALL call `current.onDone(Exit.failCause(cause))`.
3. WHEN `current.onDone(Exit.failCause(cause))` returns `null` THEN `readUpstream` SHALL call `cont()` if `readStack` is empty or `read()` if `readStack` is not empty.
4. WHEN `current.onDone(Exit.failCause(cause))` returns a non-null `doneEffect` THEN `readUpstream` SHALL run `doneEffect` and route any failure of `doneEffect` to `onFailure`, or continue to `cont()` (if `readStack` is empty) or `read()` (if `readStack` is not empty) on success.

Edge Cases:
- Failure occurs inside `closeLastSubstream` executed by `performPullFromUpstream`'s `onEffect`: downstream receives the failure cause once and does not re-poll upstream.
- Failure occurs inside `doneEffect` while draining a `Bridge`: `onFailure` sends the error to `AsyncInputProducer.error`.

### R3: Subexecutor close error propagation

User Story: As a library user, I want closing a `DrainChildExecutors` subexecutor to propagate defects from child and upstream finalizers, so that cleanup failures are not silently swallowed.

Acceptance Criteria:
1. WHEN `DrainChildExecutors.close(ex)` runs AND any child executor or `upstreamExecutor` finalizer fails with a defect THEN the returned `URIO` SHALL fail with the combined `Cause` via `IO.fromExitNow`.
2. WHEN `DrainChildExecutors.close(ex)` runs AND all child and upstream close effects are `null` THEN `DrainChildExecutors.close(ex)` SHALL return `null`.

Edge Cases:
- Multiple child finalizers die with defects: all child and upstream finalizers run and their causes combine sequentially.

### R4: Draining child completion and result combination

User Story: As a library user, I want `drainChildExecutors` to run the last child's finalizer once and combine child done values with the upstream done value, so that `concatMapWithCustom` neither double-closes resources nor drops child results.

Acceptance Criteria:
1. WHEN `drainChildExecutors` dequeues from an empty `activeChildExecutors` queue THEN the executor SHALL clear `this.closeLastSubstream` to `null` and register `lastClose` at most once (through `finishSubexecutorWithCloseEffect`).
2. WHEN `drainChildExecutors` finishes an empty `activeChildExecutors` queue THEN the executor SHALL map `subexec.upstreamDone` with `subexec.combineWithChildResult(subexec.lastDone, _)` before passing it to `finishSubexecutorWithCloseEffect`.

Edge Cases:
- `subexec.upstreamDone` is a failure `Exit`: `subexec.upstreamDone.map(...)` preserves the failure cause without calling `combineWithChildResult`.
- `lastClose` is `null`: no extra finalizer effect runs for the last child.

### R5: Preserving upstream exit during child draining

User Story: As a library user, I want `DrainChildExecutors` to keep the `Exit` passed to `onDone`, so that upstream effect failures while child executors are queued do not crash with a null reference.

Acceptance Criteria:
1. WHEN `performPullFromUpstream`'s `onDone(exit)` transitions to `DrainChildExecutors` THEN it SHALL store `exit` as `upstreamDone` instead of calling `subexec.upstreamExecutor.getDone()`.
2. WHEN `drainChildExecutors` constructs a new `DrainChildExecutors` state during draining THEN it SHALL carry forward `subexec.upstreamDone` instead of calling `subexec.upstreamExecutor.getDone()`.

Edge Cases:
- Upstream fails during a `State.Effect` while at least one child is queued in `activeChildExecutors`: `upstreamExecutor.getDone()` is `null`, but `DrainChildExecutors` retains the failure `Exit` from `onDone(exit)` and completes with that failure after children drain.

### R6: Child substream finalizer retention and cleanup

User Story: As a library user, I want finished child substream finalizers to be retained across back-to-back child completions and executed on `ChannelExecutor.close`, so that child resources never leak.

Acceptance Criteria:
1. WHEN `pullFromChild`'s `finishWithDoneValue` closes a finished `childExecutor` AND `this.closeLastSubstream` already holds a non-null finalizer THEN the executor SHALL combine the existing finalizer and the new child close effect so both run even if the first dies.
2. WHEN `pullFromChild`'s `handleSubexecFailure` handles a failing child executor THEN the executor SHALL capture and clear `this.closeLastSubstream` to `null` and include `() => lastClose` in `finishSubexecutorWithCloseEffect`.
3. WHEN `ChannelExecutor.close(exit)` runs AND `this.closeLastSubstream` is not `null` THEN `ChannelExecutor.close` SHALL clear `this.closeLastSubstream` to `null` and include that finalizer in the close sequence so its failures propagate.
4. WHEN `performPullFromUpstream`'s `onDone` finishes without draining children THEN the executor SHALL clear `this.closeLastSubstream` to `null` after capturing `lastClose`.

Edge Cases:
- Two or more children finish sequentially inside `DrainChildExecutors` or from a pre-populated `PullFromUpstream.activeChildExecutors` queue: every child's finalizer executes exactly once.
- Child 1 finishes and stores its finalizer in `this.closeLastSubstream`, then a queued sibling Child 2 fails before the next upstream pull, and an outer `catchAllCause` recovers with another `ConcatAll`: Child 1's finalizer still runs.
- A fiber running `concatMap` is interrupted after a child finishes and before the next upstream pull: `ChannelExecutor.close` executes the pending `closeLastSubstream` finalizer.

### R7: Finalizer defect handling in `doneSucceed` and `doneHalt`

User Story: As a library user, I want defects thrown by intermediate finalizers in `doneSucceed` and `doneHalt` to flow through `doneHalt`, so that outer `catchAllCause` handlers can catch them and original causes are preserved.

Acceptance Criteria:
1. WHEN `doneSucceed(z)` runs a batch of finalizers before a remaining `ContinuationK` AND `finalizerEffect` fails with `defectCause` THEN the executor SHALL invoke `this.doneHalt(defectCause)` instead of letting the defect escape `State.Effect`.
2. WHEN `doneHalt(cause)` runs a batch of finalizers before a remaining `ContinuationK` AND `finalizerEffect` fails with `defectCause` THEN the executor SHALL invoke `this.doneHalt(Cause.sequential(cause, defectCause))`.
3. WHEN `finalizerEffect` succeeds in `doneSucceed(z)` or `doneHalt(cause)` THEN the executor SHALL continue to `this.doneSucceed(z)` or `this.doneHalt(cause)` as before.

Edge Cases:
- `Channel.succeedNow(1).ensuring(IO.halt("boom")).catchAllCause(...)`: the `catchAllCause` handler receives the `"boom"` defect.
- `Channel.failNow("err").ensuring(IO.halt("boom")).catchAllCause(...)`: the `catchAllCause` handler receives `Cause.sequential(Cause.fail("err"), Cause.halt("boom"))`.

### R8: Environment scoping for `ensuring` finalizers

User Story: As a library user, I want each `ensuring` finalizer to run with the `Environment` that was active when `ensuring` registered, so that exiting an inner `provideEnvironment` does not break outer finalizers.

Acceptance Criteria:
1. WHEN `ChannelExecutor.run` executes a `ChannelTag.Ensuring` node THEN `runEnsuring` SHALL capture the current `this.providedEnv` at registration time and register a finalizer that provides that environment to `ensuring.i1`.
2. WHEN `runFinalizers` runs a list of finalizers THEN it SHALL NOT wrap the entire `IO.foreach` in `this.provide(...)`.

Edge Cases:
- `c.provideEnvironment(envA).ensuring(IO.service(TagB)).provideEnvironment(envB)`: the inner `Provide` restores `envB` and the outer `ensuring` finalizer resolves `TagB` from `envB`.
- `c.ensuring(IO.service(TagA)).provideEnvironment(envA)`: the inner `ensuring` finalizer resolves `TagA` from `envA`.

### R9: Unpiped `Read` termination

User Story: As a library user, I want a `ChannelTag.Read` node with no upstream (`this.input === null`) to terminate with `undefined` like ZIO 2, so that running an unpiped reader does not hang.

Acceptance Criteria:
1. WHEN `ChannelExecutor.run` executes `ChannelTag.Read` AND `this.input === null` THEN the executor SHALL set `this.currentChannel` to `currentChannel.i1.i0(undefined)` without returning `State.Read`.
2. WHEN `ChannelExecutor.run` executes `ChannelTag.Read` AND `this.input !== null` THEN the executor SHALL return `State.Read` targeting `this.input` as before.

Edge Cases:
- Running `Channel.readWith((_: unknown) => Channel.unit, Channel.failNow, Channel.endNow).runScoped` completes with `undefined` instead of looping forever.

### R10: Complete close execution in `finishSubexecutorWithCloseEffect`

User Story: As a library user, I want all close functions registered by `finishSubexecutorWithCloseEffect` to run even if an earlier close function dies, so that one failing finalizer does not leak sibling resources.

Acceptance Criteria:
1. WHEN `finishSubexecutorWithCloseEffect` runs its registered finalizer for `closeFns` THEN it SHALL evaluate every `closeFn(subexecDone)` and run every non-null close effect with `.result`, combine the resulting `Exit` values with `Exit.collectAll`, and complete with `IO.fromExitNow`.

Edge Cases:
- `closeFns` contains `[childClose, upstreamClose]` and `childClose` dies with a defect: `upstreamClose` still runs, and the defect propagates after both finish.
- All `closeFn(subexecDone)` return `null`: the finalizer completes with `IO.unit`.

### R11: Stack-safe finalizer popping

User Story: As a library user, I want `popNextFinalizers` to unwind deep finalizer stacks iteratively, so that channels with thousands of nested `ensuring` or `bracketOut` layers do not overflow the JavaScript call stack.

Acceptance Criteria:
1. WHEN `popNextFinalizers` pops contiguous `ContinuationFinalizer` entries from `this.doneStack` THEN it SHALL iterate with a loop (not recursive function calls) and preserve the exact LIFO pop order.

Edge Cases:
- A channel with 10,000 nested `ensuring` layers runs to completion without throwing `RangeError: Maximum call stack size exceeded`.

### R12: Empty-finalizer fast path and hot-loop hygiene

User Story: As a library user and maintainer, I want `ChannelExecutor` to avoid unnecessary allocations when no finalizers exist and to avoid duplicated child setup code, so that `Stream.flatMap` and `Channel.concatMap` stay fast and maintainable.

Acceptance Criteria:
1. WHEN `popAllFinalizers` unwinds `this.doneStack` AND finds zero finalizers THEN it SHALL return `null` without overwriting `this.inProgressFinalizer`.
2. WHEN `ChannelExecutor.close` runs AND `closeSubexecutors`, `runInProgressFinalizers`, `closeSelf`, and `closeLastSubstream` are all `null` THEN `close` SHALL return `null`.
3. `performPullFromUpstream` SHALL share a single child-setup path between the `closeLastSubstream !== null` and `closeLastSubstream === null` branches.
4. `ChannelTag.FromIO` SHALL call `this.provide(currentChannel.i0)`, `ChannelTag.Emit` SHALL set `this.currentChannel = Channel.unit`, and `runSubexecutor` and `drainChildExecutors` SHALL return `State._Emit` instead of allocating `new State.Emit()`.

### R13: Automated tests and preservation of `cancelWith`

User Story: As a maintainer, I want automated tests in `packages/io/test/channel.test.ts` covering R1 through R12 while keeping `cancelWith` intact, so that `ChannelExecutor` behavior is verified on every test run.

Acceptance Criteria:
1. The repository SHALL include `packages/io/test/channel.test.ts` with tests covering every requirement from R1 through R12.
2. `ChannelExecutor` SHALL keep `cancelWith`, `cancelled`, and `processCancellation` untouched.
3. Running `pnpm build` followed by `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run` SHALL pass with the new test suite included.

## Non-Functional Requirements

- Performance: `ChannelExecutor.close` must return `null` when a channel has no active finalizers, subexecutors, or pending substream cleanup, avoiding per-element `IO.all` allocations in `concatMap`.
- Stack safety: `popNextFinalizers` must run in O(1) call-stack depth for any number of nested finalizers.
- Compatibility: All exported types and method signatures in `packages/io/src/Channel/internal/ChannelExecutor.ts` must remain backward-compatible.

## Out of Scope

- Deleting or wiring `cancelWith`, `cancelled`, and `processCancellation` (Finding 15 in `docs/reviews/channel-executor.md`).
- Changing public APIs in `Channel`, `Stream`, or `ChannelState`.
- Modifying `runScoped.ts` or `toPull.ts`.
