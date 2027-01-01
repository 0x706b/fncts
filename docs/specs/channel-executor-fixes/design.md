# Design Document: ChannelExecutor Fixes

## Overview

This design resolves the defects documented in `docs/reviews/channel-executor.md` and specified in `docs/specs/channel-executor-fixes/requirements.md` (R1 through R13). All code changes stay inside `packages/io/src/Channel/internal/ChannelExecutor.ts`, paired with a new test suite at `packages/io/test/channel.test.ts`. No public API signatures change, and `cancelWith`, `cancelled`, and `processCancellation` remain intact.

## Architecture

`ChannelExecutor` is a pull-driven state machine invoked by `packages/io/src/Channel/api/runScoped.ts` and `packages/io/src/Channel/api/toPull.ts`. It alternates between:

- Stepping `this.currentChannel` in `ChannelExecutor.run()`.
- Stepping `this.activeSubexecutor` (`PullFromUpstream`, `PullFromChild`, `DrainChildExecutors`, `Emit`) for `ChannelTag.ConcatAll`.
- Yielding `ChannelState` values (`State._Emit`, `State._Done`, `State.Effect`, `State.Read`) to callers, which drive upstream pulls through `readUpstream`.
- Unwinding `this.doneStack` (containing `ContinuationK` and `ContinuationFinalizer` entries) through `doneSucceed`, `doneHalt`, and `close`.

No new runtime layers or external dependencies are needed. Two small module-private helpers (`combineFinalizers` and `closeSubexecutorQueue`) eliminate duplicated finalizer-combining logic and enforce uniform defect propagation.

## Components and Interfaces

### Module-private helpers in `ChannelExecutor.ts`

1. `combineFinalizers<R>(first: URIO<R, unknown> | null, second: URIO<R, unknown> | null): URIO<R, unknown> | null`
   - If both inputs are `null`, returns `null`.
   - If one input is `null`, returns the other input unchanged.
   - If both inputs are non-null, runs `first.result.zipWith(second.result, (a, b) => a.zipRight(b)).flatMap(IO.fromExitNow)`.
   - Used by `PullFromChild.close`, `ChannelExecutor.finishWithDoneValue`, and `ChannelExecutor.close` (R3, R6).

2. `closeSubexecutorQueue<R>(upstreamExecutor: ErasedExecutor<R>, activeChildExecutors: Queue<PullFromChild<R> | null>, ex: Exit<unknown, unknown>): URIO<R, unknown> | null`
   - Closes every non-null child in `activeChildExecutors`, then closes `upstreamExecutor`.
   - Folds all non-null close effects with `.result` and `Exit.zipRight`, and finishes with `finalizer.flatMap(IO.fromExitNow)` when non-null (or returns `null` when all effects are `null`).
   - Shared by `PullFromUpstream.close` and `DrainChildExecutors.close` (R3).

### `readUpstream` (`ChannelExecutor.ts:L189-L256`, R2)

In `case State.ChannelStateTag.Effect:`:

1. Do not push `current` onto `readStack` before running `current.onEffect(state.io)`.
2. Run `current.onEffect(state.io as IO<unknown, never, void>).matchCauseIO(...)`:
   - On failure (`cause`):
     - Call `const doneEffect = current.onDone(Exit.failCause(cause))`.
     - If `readStack.isEmpty`: if `doneEffect === null`, return `IO.defer(cont())`; else return `doneEffect.matchCauseIO(onFailure, () => cont())`.
     - If `!readStack.isEmpty`: if `doneEffect === null`, return `IO.defer(read())`; else return `doneEffect.matchCauseIO(onFailure, () => read())`.
   - On success:
     - Call `readStack.push(current)`.
     - Return `read()`.

This matches the `Done` branch's continuation and `onFailure` routing and guarantees `current.upstream.run()` is never called again after an effect failure.

### `ChannelExecutor.run` (`ChannelExecutor.ts:L288-L492`, R1, R9, R12)

1. `case ChannelTag.Bridge` (R1):
   - Set `this.currentChannel = currentChannel.i1;` immediately before checking `if (this.input !== null)`.
   - When `this.input !== null`, keep the existing drainer fork and restore-pipe finalizer logic.
   - When `this.input === null`, the loop advances directly to `currentChannel.i1`.
2. `case ChannelTag.Read` (R9):
   - If `this.input !== null`, return `new State.Read(this.input, ...)` as before.
   - If `this.input === null`, set `this.currentChannel = currentChannel.i1.i0(undefined)` so the loop continues with the `Read` node's `onDone` continuation (matching ZIO 2).
3. `case ChannelTag.FromIO` (R12):
   - Replace the inline `providedEnv` ternary with `const pio = this.provide(currentChannel.i0);`.
4. `case ChannelTag.Emit` (R12):
   - Set `this.currentChannel = Channel.unit;` directly (removing the unreachable `this.activeSubexecutor !== null` ternary).

### Finalizer lifecycle (`ChannelExecutor.ts`, R6, R7, R8, R10, R11, R12)

1. `popAllFinalizers(exit)` (R12):
   - Return type becomes `URIO<Env, any> | null`.
   - When `finalizers.isEmpty()`, return `null` without calling `this.storeInProgressFinalizer`.
   - When non-empty, compute `const effect = this.runFinalizers(finalizers, exit)`, call `this.storeInProgressFinalizer(effect)`, and return `effect`.
2. `popNextFinalizers()` (R11):
   - Replace the recursive `go` helper (which had lowercase `@@ tailrec`) with a `while (!this.doneStack.isEmpty())` loop:
     - Inspect `const head = this.doneStack.unsafeHead; concreteContinuation(head);`.
     - If `head._tag === ChannelTag.ContinuationK`, `break`.
     - Otherwise append `head` to `builder` and advance `this.doneStack = this.doneStack.unsafeTail`.
   - Return `builder.toList`.
3. `close(exit)` (R6, R12):
   - Capture and clear `const closeLast = this.closeLastSubstream; this.closeLastSubstream = null;`.
   - Compute `runInProgressFinalizers`, `closeSubexecutors`, and `closeSelf` (which is `null` when `popAllFinalizers` returns `null`).
   - If `closeLast === null && closeSubexecutors === null && runInProgressFinalizers === null && closeSelf === null`, return `null`.
   - Otherwise run the non-null effects sequentially inside `.uninterruptible` in order: `closeLast`, `closeSubexecutors`, `runInProgressFinalizers`, `closeSelf`, combining their `.result` exits with `Exit.zipRight` and ending with `.flatMap(IO.fromExitNow)`.
4. `finishSubexecutorWithCloseEffect(subexecDone, ...closeFns)` (R10):
   - Inside `this.addFinalizer(...)`, evaluate each `closeFn` with `IO.foreach(closeFns, (closeFn) => IO.succeed(closeFn(subexecDone)).flatMap((closeEffect) => (closeEffect !== null ? closeEffect : IO.unit)).result)`, map with `(results) => Exit.collectAll(results).getOrElse(Exit.unit as Exit<never, unknown>)`, and finish with `.flatMap(IO.fromExitNow)`.
   - Wrapping each per-element `IO` in `.result` ensures that neither synchronous throws in `closeFn(subexecDone)` nor defects in `closeEffect` abort sibling close functions.
5. `runEnsuring` and `runFinalizers` (R8):
   - In `runEnsuring(ensuring)`, capture the current `this.providedEnv` at registration time:
     - `const env = this.providedEnv;`
     - `this.addFinalizer((exit) => env === null ? ensuring.i1(exit) : ensuring.i1(exit).provideEnvironment(env));`
     - Capturing `env` by value ensures `ensuring.i1` always receives the exact environment that was active when `ChannelTag.Ensuring` executed, even if `this.providedEnv` changes before `runFinalizers` runs.
   - Remove the outer `this.provide(...)` wrapper in `runFinalizers`.
6. `doneSucceed` and `doneHalt` (R7):
   - In `doneSucceed(z)`, replace `.uninterruptible.flatMap(() => IO.succeed(() => this.doneSucceed(z)))` with:
     ```ts
     .uninterruptible.matchCauseIO(
       (cause) => IO.succeed(() => this.doneHalt(cause)),
       () => IO.succeed(() => this.doneSucceed(z)),
     )
     ```
   - In `doneHalt(cause)`, replace `.uninterruptible.flatMap(() => IO.succeed(() => this.doneHalt(cause)))` with:
     ```ts
     .uninterruptible.matchCauseIO(
       (finalizerCause) => IO.succeed(() => this.doneHalt(Cause.sequential(cause, finalizerCause))),
       () => IO.succeed(() => this.doneHalt(cause)),
     )
     ```

### Subexecutor transitions (`ChannelExecutor.ts`, R4, R5, R6, R12)

1. `runSubexecutor` (`L648`) and `drainChildExecutors` (`L868`, R12):
   - Return `State._Emit` instead of `new State.Emit()`.
2. `performPullFromUpstream` (R5, R6, R12):
   - Extract a local `setupChild` closure inside `onEmit` so the `if (this.closeLastSubstream !== null)` and `else` branches share one implementation (R12).
   - In `onDone(exit)`, when `subexec.activeChildExecutors.some((_) => _ !== null)` is true, construct `DrainChildExecutors` with `exit` instead of `subexec.upstreamExecutor.getDone()` (R5).
   - In `onDone(exit)`, when no children remain, capture `const lastClose = this.closeLastSubstream; this.closeLastSubstream = null;` before calling `finishSubexecutorWithCloseEffect` (R6).
3. `drainChildExecutors` (R4, R5):
   - When `activeChildExecutors` is empty:
     - Capture `const lastClose = this.closeLastSubstream; this.closeLastSubstream = null;`.
     - Remove the duplicate `if (lastClose !== null) { this.addFinalizer((_) => lastClose); }`.
     - Pass `subexec.upstreamDone.map((_) => subexec.combineWithChildResult(subexec.lastDone, _))` to `finishSubexecutorWithCloseEffect`.
   - When `activeChildExecutors` is non-empty (both `activeChild === null` and `activeChild !== null` branches):
     - Pass `subexec.upstreamDone` instead of `subexec.upstreamExecutor.getDone()`.
4. `pullFromChild` (`handleSubexecFailure` and `finishWithDoneValue`, R6):
   - In `handleSubexecFailure(cause)`, capture and clear `const lastClose = this.closeLastSubstream; this.closeLastSubstream = null;` and pass `() => lastClose` alongside `(_) => parentSubexecutor.close(_)` and `(_) => childExecutor.close(_)` to `finishSubexecutorWithCloseEffect`.
   - In `finishWithDoneValue`, replace `this.closeLastSubstream = childExecutor.close(Exit.succeed(doneValue))` in both `PullFromUpstream` and `DrainChildExecutors` cases with:
     `this.closeLastSubstream = combineFinalizers(this.closeLastSubstream, childExecutor.close(Exit.succeed(doneValue)));`.

## Data Models

No data model changes. `ChannelPrimitive`, `ChannelState`, `PullFromUpstream`, `PullFromChild`, `DrainChildExecutors`, and `Emit` retain their existing fields. `popAllFinalizers` narrows its return type from `URIO<Env, any>` to `URIO<Env, any> | null`, which is private to `ChannelExecutor`.

## Error Handling

| Scenario | Previous Behavior | New Behavior |
|---|---|---|
| `readUpstream` `State.Effect` fails | Re-polls `current.upstream.run()`; `doneEffect` errors bypass `onFailure` | Calls `current.onDone(Exit.failCause(cause))` once; routes `doneEffect` errors to `onFailure` |
| `DrainChildExecutors.close` finalizer dies | Defect wrapped in `Exit.succeed(Exit.failCause(...))` and swallowed | Defect re-thrown via `IO.fromExitNow` |
| Upstream fails in `State.Effect` with queued children | `DrainChildExecutors.upstreamDone` is `null`, causing `TypeError` | `DrainChildExecutors` stores `exit` from `onDone(exit)` and completes with that failure |
| Finalizer dies in `doneSucceed` / `doneHalt` | Defect escapes `State.Effect` and bypasses outer `catchAllCause` | Routed through `doneHalt` (combined with `Cause.sequential` in `doneHalt`) |
| One close function dies in `finishSubexecutorWithCloseEffect` | Remaining close functions skipped | All close functions run via `.result`; causes combined with `Exit.collectAll` |
| Unpiped `ChannelTag.Read` | Infinite loop | Advances to `read.i1.i0(undefined)` |

## Key Decisions

### Decision: Capture `providedEnv` at registration time in `runEnsuring`

Context: `runFinalizers` currently wraps `IO.foreach(finalizers, ...)` in `this.provide(...)`. When a `Provide` restore finalizer and an outer `Ensuring` finalizer run in the same batch, the outer finalizer receives the inner environment.

Options Considered:
1. Capture `const env = this.providedEnv` in `runEnsuring` and wrap `ensuring.i1` at registration time, removing `this.provide(...)` from `runFinalizers`.
2. Call `this.provide(cont(exit))` inside each iteration of `IO.foreach` in `runFinalizers` so `Provide`'s restore finalizer updates `this.providedEnv` before the next finalizer runs.

Decision: Option 1.

Rationale: Option 1 avoids depending on mutable `this.providedEnv` timing during `IO.foreach` and guarantees each `ensuring` finalizer sees the exact environment present when it registered.

### Decision: Keep `cancelWith`, `cancelled`, and `processCancellation`

Context: `cancelWith` currently has no callers in the repository.

Decision: Keep `cancelWith`, `cancelled`, and `processCancellation` unchanged per user decision.

## Testing Strategy

Create `packages/io/test/channel.test.ts` using `suite`, `test.io`, and `@fncts/test/control/Assertion` (matching `packages/io/test/io.test.ts`):

- R1: `Bridge` (`embedInput`) with a piped upstream and with `input === null`.
- R2: `readUpstream` effect failure via a failing `closeLastSubstream` in `performPullFromUpstream`'s `onEffect` (or a direct `readUpstream` test with a failing `State.Effect`), verifying upstream pull count does not increment after failure, plus a `Bridge` test with a failing `doneEffect` verifying `onFailure` forwards the error.
- R3: `DrainChildExecutors.close` defect propagation when interrupting a channel while draining yielded children whose finalizer dies.
- R4: `drainChildExecutors` with `ChildExecutorDecision.Yield` where upstream finishes before children, verifying last child finalizer runs once and `combineWithChildResult` receives combined `lastDone`.
- R5: Upstream effect failure while children are queued in `concatMapWithCustom`, verifying no `TypeError` and failure propagation.
- R6: Multiple children finishing in `DrainChildExecutors` with finalizers (verifying every child finalizer runs once), a finished child followed by a failing queued sibling child recovered by `catchAllCause` into another `ConcatAll` (verifying `handleSubexecFailure` closes `closeLastSubstream`), and interrupting a `concatMap` right after a child finishes (verifying `closeLastSubstream` runs on `close`).
- R7: Finalizer defects in `doneSucceed` and `doneHalt` caught by outer `catchAllCause` (verifying both causes are present on failure).
- R8: `provideEnvironment` + `ensuring` nesting (`envB` outer, `envA` inner) verifying outer finalizer resolves `envB`'s service and inner finalizer resolves `envA`'s service.
- R9: Unpiped `Channel.readWith` / `Channel.id` terminating with `undefined`.
- R10: `finishSubexecutorWithCloseEffect` running upstream close even when child close dies.
- R11: 10,000 nested `ensuring` layers completing without stack overflow.
- R12: `ChannelExecutor.close` returning `null` for a channel with no finalizers.

Validation commands:
1. `pnpm build`
2. `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run`
