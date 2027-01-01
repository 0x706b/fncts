# Implementation Plan: ChannelExecutor Fixes

- [x] 1. Add shared finalizer helpers and fix subexecutor close propagation
- [x] 1.1 Add `combineFinalizers` and `closeSubexecutorQueue` helpers in `packages/io/src/Channel/internal/ChannelExecutor.ts`
  - Implement module-private `combineFinalizers` using `.result`, `Exit.zipRight`, and `IO.fromExitNow`.
  - Implement module-private `closeSubexecutorQueue` closing all non-null children in `activeChildExecutors` and `upstreamExecutor`, ending with `finalizer.flatMap(IO.fromExitNow)` when non-null.
  - Update `PullFromUpstream.close`, `DrainChildExecutors.close`, and `PullFromChild.close` to use these helpers.
  - _Requirements: R3_

- [x] 2. Fix `readUpstream` and `ChannelExecutor.run`
- [x] 2.1 Fix `State.ChannelStateTag.Effect` handling in `readUpstream` (`packages/io/src/Channel/internal/ChannelExecutor.ts`)
  - Remove `readStack.push(current)` before `current.onEffect(state.io)`.
  - Use `matchCauseIO` on `current.onEffect(state.io)`: push `current` and call `read()` only on success; on failure, call `current.onDone(Exit.failCause(cause))`, route `doneEffect` failures to `onFailure`, and continue to `cont()` or `read()` according to `readStack.isEmpty`.
  - _Requirements: R2_

- [x] 2.2 Fix `Bridge`, `Read`, `FromIO`, and `Emit` cases in `ChannelExecutor.run` (`packages/io/src/Channel/internal/ChannelExecutor.ts`)
  - Set `this.currentChannel = currentChannel.i1` at the start of `case ChannelTag.Bridge`.
  - In `case ChannelTag.Read`, advance `this.currentChannel = currentChannel.i1.i0(undefined)` when `this.input === null`.
  - Replace the `providedEnv` ternary in `case ChannelTag.FromIO` with `this.provide(currentChannel.i0)`.
  - Set `this.currentChannel = Channel.unit` in `case ChannelTag.Emit`.
  - Keep `cancelWith`, `cancelled`, and `processCancellation` untouched.
  - _Requirements: R1, R9, R12, R13_

- [x] 3. Fix finalizer lifecycle, environment scoping, and defect propagation
- [x] 3.1 Fix `popAllFinalizers`, `popNextFinalizers`, and `close` (`packages/io/src/Channel/internal/ChannelExecutor.ts`)
  - Return `null` from `popAllFinalizers` when `finalizers.isEmpty()` without storing `inProgressFinalizer`.
  - Rewrite `popNextFinalizers` with a `while (!this.doneStack.isEmpty())` loop preserving LIFO order.
  - Capture and clear `this.closeLastSubstream` in `close()`, return `null` when all four cleanup slots are `null`, and run non-null cleanups sequentially inside `.uninterruptible` with `.result` + `Exit.zipRight` + `IO.fromExitNow`.
  - _Requirements: R6, R11, R12_

- [x] 3.2 Fix `finishSubexecutorWithCloseEffect`, `runEnsuring`, `runFinalizers`, `doneSucceed`, and `doneHalt` (`packages/io/src/Channel/internal/ChannelExecutor.ts`)
  - Update `finishSubexecutorWithCloseEffect` to run every close function with `.result`, combine with `Exit.collectAll`, and finish with `IO.fromExitNow`.
  - Capture `this.providedEnv` in `runEnsuring` when registering `ensuring.i1` and remove `this.provide(...)` from `runFinalizers`.
  - Update `doneSucceed` and `doneHalt` to use `matchCauseIO` on finalizer effects, routing defects to `this.doneHalt(defectCause)` in `doneSucceed` and `this.doneHalt(Cause.sequential(cause, defectCause))` in `doneHalt`.
  - _Requirements: R7, R8, R10_

- [x] 4. Fix subexecutor transitions in `ConcatAll`
- [x] 4.1 Fix `performPullFromUpstream`, `drainChildExecutors`, `pullFromChild`, and `runSubexecutor` (`packages/io/src/Channel/internal/ChannelExecutor.ts`)
  - Extract a single child-setup closure in `performPullFromUpstream` to remove the duplicated 30-line block.
  - Pass `exit` (in `performPullFromUpstream`) and `subexec.upstreamDone` (in `drainChildExecutors`) when constructing `DrainChildExecutors`.
  - Clear `this.closeLastSubstream` in `performPullFromUpstream`'s non-draining `onDone` path and in `drainChildExecutors`'s empty-queue path.
  - Remove the duplicate `this.addFinalizer((_) => lastClose)` in `drainChildExecutors` and map `subexec.upstreamDone` through `subexec.combineWithChildResult(subexec.lastDone, _)`.
  - Update `pullFromChild`'s `handleSubexecFailure` to capture and clear `this.closeLastSubstream` and pass `() => lastClose` to `finishSubexecutorWithCloseEffect`.
  - Update `pullFromChild`'s `finishWithDoneValue` to combine `this.closeLastSubstream` via `combineFinalizers` instead of overwriting it.
  - Return `State._Emit` instead of `new State.Emit()` in `runSubexecutor` and `drainChildExecutors`.
  - _Requirements: R4, R5, R6, R12_

- [x] 5. Add tests and run validation
- [x] 5.1 Create `packages/io/test/channel.test.ts`
  - Add test suites using `@fncts/test/vitest` covering R1 (`Bridge` with and without upstream), R2 (`readUpstream` effect failure via failing `closeLastSubstream` / direct `State.Effect` and `Bridge` `doneEffect` error forwarding), R3 (`DrainChildExecutors.close` defect propagation), R4 (`drainChildExecutors` single close and `combineWithChildResult`), R5 (upstream effect failure with queued children), R6 (back-to-back child finalizers, finished child followed by failing queued sibling recovered into another `ConcatAll`, and interruption cleanup of `closeLastSubstream`), R7 (finalizer defects in `doneSucceed` and `doneHalt` caught by `catchAllCause`), R8 (`provideEnvironment` + `ensuring` scoping), R9 (unpiped `Read` with `Channel.readWith((_: unknown) => Channel.unit, Channel.failNow, Channel.endNow).runScoped`), R10 (`finishSubexecutorWithCloseEffect` sibling close on defect), R11 (10,000 nested `ensuring` layers), and R12 (`ChannelExecutor.close` returning `null` when no finalizers exist).
  - _Requirements: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12, R13_

- [x] 5.2 Run build and test validation
  - Run `pnpm build`.
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run` and verify all `@fncts/io` tests pass.
  - _Requirements: R13_
