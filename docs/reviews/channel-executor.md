What this change does: `packages/io/src/Channel/internal/ChannelExecutor.ts` is the state machine (interpreter) that runs `Channel` and `Stream` pipelines, handling upstream reads, child sub-streams (`ConcatAll`), environments, and cleanup finalizers. This review checks it against ZIO 2's `ChannelExecutor`, assuming general-purpose streaming load (high-throughput, long-running, concurrent streams with nested `concatMap` and scoped resources).

## Must fix

1. **`Bridge` loops forever and never runs the wrapped channel** (`ChannelExecutor.ts:L304–358`)
   - **What this is:** Runs a bridged channel (`Channel.embedInput`) by forking a background drainer that feeds an `AsyncInputProducer`.
   - **Problem:** It never sets `this.currentChannel = currentChannel.i1`. If `this.input` is `null`, the `while (result === null)` loop spins forever on the first step; if `this.input` is non-null, it forks the drainer, clears `this.input`, and then spins forever on the very next `run()` call.
   - **Fix:** Set `this.currentChannel = currentChannel.i1;` at the top of `case ChannelTag.Bridge:` (matching ZIO's `Bridge` case).
   - **If we skip it:** Any channel using `embedInput` hangs the thread forever.

2. **Failed upstream effect re-polls a failed upstream in `readUpstream`** (`ChannelExecutor.ts:L234–246`)
   - **What this is:** Runs an upstream effect (`State.Effect`) while pulling from an upstream channel.
   - **Problem:** It pushes `current` back onto `readStack` before running `current.onEffect(state.io)`, and on failure it calls `current.onDone(Exit.failCause(cause))` and then `.flatMap(() => read())`. Because `current` is still on `readStack`, `read()` pops `current` and calls `current.upstream.run()` a second time after already transitioning downstream; also, a failure in `doneEffect` bypasses `onFailure` (breaking `Bridge` error forwarding).
   - **Fix:** Use `matchCauseIO` on `current.onEffect(state.io)`: only push `current` and call `read()` on success; on failure, run `doneEffect` and continue with `cont()` if `readStack.isEmpty` or `read()` otherwise (routing `doneEffect` errors to `onFailure`, just like the `Done` case).
   - **If we skip it:** Any defect in an upstream effect or `closeLastSubstream` double-polls upstream and corrupts downstream state.

3. **`DrainChildExecutors.close` swallows cleanup failures** (`ChannelExecutor.ts:L132–157`)
   - **What this is:** Closes the upstream and all queued child executors when a `ConcatAll` channel is closed while draining remaining children.
   - **Problem:** Unlike `PullFromUpstream.close` right above it, `DrainChildExecutors.close` forgets `.flatMap(IO.fromExitNow)`. It returns an `IO` that succeeds with an `Exit` value instead of re-failing, so defects thrown by child or upstream finalizers are silently dropped.
   - **Fix:** Share one helper for `PullFromUpstream.close` and `DrainChildExecutors.close` that ends with `finalizer.flatMap(IO.fromExitNow)`.
   - **If we skip it:** Cleanup defects during child draining disappear silently.

4. **`drainChildExecutors` runs the last child's finalizer twice and drops child results** (`ChannelExecutor.ts:L832–845`)
   - **What this is:** Finishes a `ConcatAll` subexecutor once all remaining child streams have drained.
   - **Problem:** It registers `lastClose` with `this.addFinalizer` on line 837 and then passes `() => lastClose` to `finishSubexecutorWithCloseEffect` on line 841, which registers it a second time (and never clears `this.closeLastSubstream`). On line 840 it also passes raw `subexec.upstreamDone` instead of combining it with `subexec.lastDone` via `subexec.combineWithChildResult`.
   - **Fix:** Delete the duplicate `if (lastClose !== null) this.addFinalizer(...)`, clear `this.closeLastSubstream = null`, and pass `subexec.upstreamDone.map((_) => subexec.combineWithChildResult(subexec.lastDone, _))`.
   - **If we skip it:** Finalizers run twice (double-closing resources), and `concatMapWithCustom` returns the wrong done value whenever upstream finishes before its children.

5. **`DrainChildExecutors` crashes with `TypeError` if upstream failed during an effect** (`ChannelExecutor.ts:L804, L857, L875`)
   - **What this is:** Stores upstream's final `Exit` inside `DrainChildExecutors` so it can be returned after children finish draining.
   - **Problem:** It reads `subexec.upstreamExecutor.getDone()` instead of using the `exit` parameter in `performPullFromUpstream` and `subexec.upstreamDone` in `drainChildExecutors`. If upstream failed inside `State.Effect`, `getDone()` is still `null`, so `finishSubexecutorWithCloseEffect` crashes on `subexecDone.match(...)`.
   - **Fix:** Pass `exit` at line 804 and `subexec.upstreamDone` at lines 857 and 875.
   - **If we skip it:** Upstream effect failures while child streams are queued crash with a null-dereference error.

6. **Child stream finalizers leak on back-to-back children and on `close()`** (`ChannelExecutor.ts:L923, L939, L561–587`)
   - **What this is:** Tracks the finished child stream's cleanup effect in `this.closeLastSubstream` until the next upstream pull.
   - **Problem:** When a child finishes in `DrainChildExecutors` or when another child is already queued in `PullFromUpstream`, `this.closeLastSubstream` is never run before the next child finishes and overwrites it. Also, `ChannelExecutor.close` never runs `this.closeLastSubstream`, so interrupting a channel between a child finishing and the next upstream pull leaks that child's finalizer.
   - **Fix:** Combine `this.closeLastSubstream` instead of overwriting it (running both via `.result` + `zipRight` + `fromExitNow`), and include `this.closeLastSubstream` (and clear it) in `ChannelExecutor.close`.
   - **If we skip it:** Resources (files, connections, scopes) opened by child streams are silently leaked.

7. **Finalizer defects in `doneSucceed` and `doneHalt` bypass outer `catchAllCause` handlers** (`ChannelExecutor.ts:L996–1011, L1036–1051`)
   - **What this is:** Runs finalizers popped from `doneStack` before continuing to the next `flatMap` or `catchAllCause` continuation.
   - **Problem:** Both methods chain `.flatMap(() => IO.succeed(() => this.doneSucceed(z)))` (or `doneHalt(cause)`). If `finalizerEffect` dies with a defect, the defect escapes `State.Effect` directly instead of being passed to `doneHalt` (and in `doneHalt`, the original `cause` is dropped instead of combined with the finalizer's defect).
   - **Fix:** Use `matchCauseIO` on the finalizer effect: in `doneSucceed`, route defects to `IO.succeed(() => this.doneHalt(defectCause))`; in `doneHalt`, route them to `IO.succeed(() => this.doneHalt(cause.sequential(defectCause)))`.
   - **If we skip it:** Outer `catchAllCause` handlers cannot catch finalizer defects, and original failure causes are lost.

8. **Outer `ensuring` finalizers run with the wrong `Environment` after `provideEnvironment`** (`ChannelExecutor.ts:L619–629, L1090–1093`)
   - **What this is:** Runs a batch of finalizers while restoring any `providedEnv` set by `Channel.provideEnvironment`.
   - **Problem:** `runFinalizers` wraps the whole `IO.foreach` in `this.provide(...)` using the inner `providedEnv`. In `c.provideEnvironment(envA).ensuring(needsB).provideEnvironment(envB)`, the restore-env finalizer runs first, but `needsB` still executes inside `.provideEnvironment(envA)` and crashes with a missing service.
   - **Fix:** Wrap `ensuring.i1` in `this.provide(...)` inside `runEnsuring` (just like `runBracketOut` already does at line 1082) and remove `this.provide(...)` from `runFinalizers`.
   - **If we skip it:** Mixing `provideEnvironment` and `ensuring` crashes with missing-service defects or reads the wrong service instance.

9. **Unpiped `Channel.readWith` / `Channel.id` loops forever** (`ChannelExecutor.ts:L198–200, L378–393`)
   - **What this is:** Reads from `this.input` when interpreting a `ChannelTag.Read` node.
   - **Problem:** When `this.input` is `null` (for example `Channel.id<unknown, unknown, unknown>().runScoped`), `run()` returns `State.Read(null, ...)` without changing `this.currentChannel`, and `readUpstream` immediately calls `cont()`, which calls `run()` on the same `Read` node forever.
   - **Fix:** In `case ChannelTag.Read:`, if `this.input === null`, advance `this.currentChannel = currentChannel.i1.i0(undefined)` instead of returning `State.Read(null, ...)`.
   - **If we skip it:** Running any unpiped reader channel hangs forever.

10. **First close defect skips remaining close functions in `finishSubexecutorWithCloseEffect`** (`ChannelExecutor.ts:L596–617`)
    - **What this is:** Registers a finalizer to close the subexecutor's resources (e.g., last child + upstream, or parent + child) when a subexecutor ends.
    - **Problem:** It runs `closeFns` with `IO.foreachDiscard`, which stops on the first defect. If closing `lastClose` or `parentSubexecutor` throws a defect, `upstreamExecutor.close` / `childExecutor.close` is never called.
    - **Fix:** Run each `closeFn` with `.result`, combine the exits with `Exit.collectAll`, and finish with `IO.fromExitNow` (matching `runFinalizers`).
    - **If we skip it:** One failing finalizer leaks upstream or child resources.

11. **`popNextFinalizers` is not tail-recursive and can stack-overflow** (`ChannelExecutor.ts:L518–537`)
    - **What this is:** Pops contiguous finalizers from `this.doneStack` up to the next `ContinuationK`.
    - **Problem:** The annotation is spelled `@@ tailrec` (lowercase `r`) instead of `@@ tailRec`. The compiled output (`packages/io/dist/_mjs/Channel/internal/ChannelExecutor.mjs:L362–372`) is a plain recursive function, so deeply nested `ensuring` / `bracketOut` chains throw `RangeError: Maximum call stack size exceeded`.
    - **Fix:** Replace `go` with a simple `while (!this.doneStack.isEmpty())` loop (or fix the annotation to `@@ tailRec`).
    - **If we skip it:** Channels with thousands of scoped finalizers crash with a stack overflow.

## Should fix

12. **`popAllFinalizers` never returns `null`, hurting hot-path `concatMap` speed** (`ChannelExecutor.ts:L494–516, L561–587`)
    - **What this is:** Collects all remaining finalizers on `doneStack` when closing an executor.
    - **Problem:** When `finalizers` is empty, it returns `IO.unit` instead of `null` (and stores `IO.unit` in `inProgressFinalizer`). That makes `close()` always return a non-null `IO.all([...])` wrapper, which makes `this.closeLastSubstream !== null` always true in `performPullFromUpstream` and forces an extra effect step per element on every `concatMap` / `Stream.flatMap` even when children have no finalizers.
    - **Fix:** Return `null` from `popAllFinalizers` when `finalizers.isEmpty()` (without touching `inProgressFinalizer`), matching ZIO.
    - **If we skip it:** Every element in `Stream.flatMap` / `Channel.concatMap` pays an unnecessary `IO.all` allocation and async effect hop.

13. **Zero tests exist for `Channel` or `ChannelExecutor`** (`packages/io/test/`)
    - **What this is:** Core interpreter powering `Channel` and `Stream`.
    - **Problem:** There are no tests anywhere in `packages/` that exercise `ChannelExecutor` (piping, `Bridge`, `ConcatAll`, `DrainChildExecutors`, finalizer ordering, `provideEnvironment` + `ensuring`, or error handling).
    - **Fix:** Add a `packages/io/test/channel.test.ts` covering `pipeTo`, `embedInput` (`Bridge`), `concatMapWithCustom` (including `Yield` / `DrainChildExecutors`), `ensuring` + `provideEnvironment`, and finalizer defects.
    - **If we skip it:** Regressions like the ones above ship unnoticed.

14. **Duplicated 30-line child setup in `performPullFromUpstream`** (`ChannelExecutor.ts:L729–793`)
    - **What this is:** Creates a `ChannelExecutor` for a newly pulled upstream element and wraps it in `PullFromChild` (and optional `Emit`).
    - **Problem:** The `if (this.closeLastSubstream !== null)` and `else` branches contain two identical 30-line copies of the child setup logic.
    - **Fix:** Extract a local `const onEmitted = () => { ... }` closure and call it either directly or inside `.map(onEmitted)`.
    - **If we skip it:** Future fixes to child setup must be applied twice and can drift (as already happened with `DrainChildExecutors.close`).

15. **Unused `cancelWith` / `processCancellation` code** (`ChannelExecutor.ts:L264, L284–286, L589–594`)
    - **What this is:** External cancellation hook checked on every iteration of the `run()` loop.
    - **Problem:** `cancelWith` has zero callers anywhere in the repository, yet `if (this.cancelled !== null)` is checked on every step of the hot loop.
    - **Fix:** Delete `cancelled`, `cancelWith`, `processCancellation`, and the branch in `run()` (or wire it if you plan to use it in `toPull` / `mergeWith`).
    - **If we skip it:** Dead code stays in the hot interpreter loop.

## Nice to have

16. **Small hot-loop allocations and redundant helpers** (`ChannelExecutor.ts:L405–408, L436, L648, L868`)
    - **What this is:** Hot-path state transitions in `run()`, `runSubexecutor()`, and `drainChildExecutors()`.
    - **Problem:** `ChannelTag.FromIO` duplicates `this.provide(...)`; `ChannelTag.Emit` checks `this.activeSubexecutor !== null` even though line 295 guarantees it is `null`; lines 648 and 868 allocate `new State.Emit()` instead of reusing `State._Emit`.
    - **Fix:** Use `this.provide(currentChannel.i0)`, set `this.currentChannel = Channel.unit` in `Emit`, and return `State._Emit` at lines 648 and 868.
    - **If we skip it:** Minor extra allocations per emitted item and a few unnecessary lines.

Verdict: fix 1 through 11 first.
Lean: ~70 lines removable (deduplicating `performPullFromUpstream`, sharing `close` between `PullFromUpstream` and `DrainChildExecutors`, removing dead `cancelWith` and redundant checks).
Not checked: ZIO 2's latest `ChannelExecutor.scala` source verbatim (network access in search only returned summaries, so every finding above was verified directly against `ChannelExecutor.ts`, its compiled `.mjs`, and its callers).
