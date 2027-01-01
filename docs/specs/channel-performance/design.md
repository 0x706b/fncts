# Design: Channel performance on a single JavaScript thread

[Requirements](requirements.md) · [Tasks](tasks.md) · [Benchmark runner](../benchmark-workspace/design.md)

## Scope and evidence (C2, C3)

Optimize `packages/io/src/Channel` after measuring it. Synchronous JavaScript can update private state without interference from another fiber until it gives up control. A callback can reenter code, and a suspended fiber can resume after another fiber changes shared state. Do not move mutations across these boundaries without accounting for both paths. `packages/base/src/internal/AtomicReference.ts` already uses a plain field. Removing JVM locks is not the goal.

Research used [ZIO v2.2.0](https://github.com/zio/zio/releases/tag/v2.2.0) and the default branch at `4ab507757d73c0e173a779dde782bb78b4f4534f`:

- [ChannelExecutor.scala](https://github.com/zio/zio/blob/4ab507757d73c0e173a779dde782bb78b4f4534f/streams/shared/src/main/scala/zio/stream/internal/ChannelExecutor.scala) uses a mutable continuation stack. Its atomic exchange and retry operations protect pending child cleanup. fncts already clears a plain `closeLastSubstream` field when it takes that work. Preserve ownership and order rather than porting the atomic operations.
- [ZChannel.mapOutZIOPar](https://github.com/zio/zio/blob/4ab507757d73c0e173a779dde782bb78b4f4534f/streams/shared/src/main/scala/zio/stream/ZChannel.scala#L725-L815) starts a worker, waits for its start latch, and offers the fiber to a queue. Adopt that sequence and ordered awaiting. Do not copy ZIO's extra buffer, failure aggregation, or public parameters.

Keep fncts APIs, the IO runtime, and the other coordination protocols unchanged. Do not change invalid concurrency behavior as part of this work, with one approved exception: `packages/io/src/IO/api/withChildren.ts` attaches `.supervised(supervisor)` using `Supervisor.track(true)` (matching `IO.ensuringChildren`) so `mergeAllWith` child cleanup works. Paired benchmark comparisons (especially `merge-bounded`) should account for this change and weak-set tracking overhead. A successful comparison does not excuse a correctness failure.

## Workloads and baseline (C1)

After the benchmark workspace works independently, add `packages/benchmarks/src/channel.ts`, register `channel` in `src/suites.ts`, and declare the imported `@fncts/io` and `@fncts/base` workspace dependencies, build references, and lockfile entries. Run `pnpm --filter @fncts/benchmarks bench channel` after building. Use TypeScript Plus operators against the same public entry points as `packages/io/test/channel.test.ts`. Use `IO.unsafeRunPromise` or the exported `unsafeRunPromise` from `IO/runtime.ts` for each complete scoped program. A rejected program fails the run.

Use integers 0 through 255 and concurrency 4 unless stated otherwise. Record group, size, depth, concurrency, buffer size and suspension mode where applicable in `params`. Use stable case names. Each row with variants produces a separate result per variant.

| Group | Cases | Work and result |
| --- | --- | --- |
| Sequential | `pipe-1`, `pipe-32` | Pass the input through 1 or 32 identity stages. Collect outputs and the terminal value. |
| Sequential | `pull` | Run `toPull` in a scope and consume through the terminal `Left`. |
| Sequential | `concat` | Use `concatMap` with one short child per input. Emit two distinct values per child. |
| Sequential | `finalizers` | Nest 64 `ensuring` callbacks around the source. Record cleanup order through scope close. |
| Concurrent | `handoff` | Run one producer and one consumer through `SingleProducerAsyncInput` until completion. Await both. |
| Concurrent | `merge-two` | Use `mergeWith` to interleave even and odd sources. Await both exits. |
| Concurrent | `merge-bounded` | Use `mergeAllWith` on 32 children of 8 elements each, buffer 8 and `BackPressure`. Combine completion counts. |
| Concurrent | `map-now`, `map-suspend` | Use `mapOutConcurrentIO` to double inputs immediately or after a fiber yield. |

Prepare immutable inputs outside timing. Create fresh execution state per invocation. Include draining, collecting results, and scope release in the timed promise. In `check`, compare full arrays to independent expected values and verify terminal results and finalizer traces. For merges compare the multiset with multiplicities and each source's order, not a particular interleaving. For mapping require exact input order. Run all cases on unchanged Channel before optimizing. Profile representative cases separately with Node's CPU profiler. Do not use profiled runs as timing evidence.

## Executor and handoff changes (C2, C3)

Use the profile to choose changes. Measure each independently. These are candidates, not a requirement to rewrite every file.

1. In `internal/ChannelExecutor.ts`, evaluate a private array for `doneStack` instead of a persistent `List`. Use the end as the top. Update every push, pop, peek and unwind together. In `doneSucceed` and `doneHalt`, leave terminal finalizers for `close` when there is no continuation below them. Otherwise detach only the finalizers above the next continuation in pop order before returning an effect. Keep `inProgressFinalizer`, environment restoration, cause combination and the empty fast path. Never close over an array that a later run mutates.
2. In `readUpstream`, measure the cost of read frames, callback closures and deferred IO. The read stack is already mutable. Reuse private scratch state only within a traversal. Preserve the suspended continuation, the effect failure route through `onDone`, and the null-upstream case. Do not replace scheduler boundaries with an unbounded synchronous loop. Exercise both `api/runScoped.ts` and `api/toPull.ts`.
3. In `pullFromUpstream`, `pullFromChild` and `drainChildExecutors`, target redundant temporary state only where no delayed callback or close action retains it. Keep the child queue's null pull markers, both pull strategies, child decisions, separators, and exactly one owner for each pending close. Use the existing [executor fixes](../channel-executor-fixes/design.md) as regression context.
4. In `internal/SingleProducerAsyncInput.ts`, evaluate avoiding a fresh producer notification when `emit` can deliver to one of several consumers. Keep state inspection and transition together in `Ref.modify`. Do not perform effects inside the transition or use an earlier snapshot after a suspension. If no safe allocation path exists, skip this candidate. In `api/mergeWith.ts` and `api/mergeAllWith.ts`, use profiles to find redundant per-element wrappers. Keep races, latches, queues, merge strategies and cancellation behavior intact.

## Ordered fiber handles (C3)

Rewrite `api/mapOutConcurrentIO.ts`. Today the producer queues an effect that waits on a result `Future` before forking the worker. Replace it with a FIFO of capacity `n` containing `Either<Exit<OutErr, OutDone>, Fiber<OutErr | OutErr1, OutElem1>>`. A left entry is the upstream terminal exit. A right entry is a worker handle. Keep the input bridge, upstream error signal, start latch and semaphore. Remove the result future, its fulfillment, and the queued await effect.

1. Use a scoped producer with structured child workers. Keep one producer responsible for pulls and offers. Mask only the short ownership transitions. Make pull, permit acquisition, mapper execution, latch wait, terminal barrier and blocked offers interruptible even inside an uninterruptible caller. Install producer cleanup before exposing the consumer. On scope exit stop the producer, interrupt and await outstanding children, and shut down the queue and bridge without depending on another consumer take.
2. For an element, fork a supervised child of the producer. Under `withPermit`, signal the start latch and evaluate the mapper lazily, racing the existing upstream error signal. Return the mapper value or full cause as the worker exit. Do not signal a new global failure for an ordinary mapper failure. Preserve ordered observation. Avoid per-element `forkIn` registrations on a long-lived scope: `IO/api/forkIn.ts` registers `fiber.interrupt` until scope close. Use structured child lifetime and a producer finalizer instead. A worker that exits before signaling must unblock the producer with its cause, for example via a failure handler around permit acquisition that fails the pending latch. Do not lose the failure if the latch already succeeded.
3. Await the latch and offer the handle before pulling again. If the queue is full, only this handle can be pending outside it on the producer side. The consumer can also hold the handle it already took. A completed mapper releases its permit even if its offer still waits. At most `n` mappers execute at once. Once a handle is queued, only the consumer removes it. If shutdown interrupts the offer, the worker remains under producer supervision.
4. On upstream failure, fail the existing error signal with the full cause so outstanding workers can terminate. On either upstream exit, wait for all started workers to release their permits before the producer exits. Enqueue the terminal exit after all handles. Keep the producer alive until children have published their exits so structured shutdown cannot interrupt a worker between permit release and exit publication. Await live child exits without inheriting refs before normal producer return. On cancellation interrupt them instead of waiting for successful completion.
5. The consumer takes one entry at a time. For a handle, use `fiber.await.flatMap(IO.fromExitNow)` and emit the success or propagate the full cause. Do not use `join`: `Fiber/api/join.ts` also inherits fiber refs. For a terminal exit, end with its value or propagate its cause. On downstream failure or early close, use the same scope cleanup as interruption.

Document the observable change on `mapOutConcurrentIO` and `Stream.mapIOConcurrently` in `packages/io/src/Stream/api.ts`: with a full queue one additional mapper can start, so side effects can occur even if downstream stops before that result is consumed. The queue capacity and active limit stay `n`. Do not expose a new option.

## Correctness checks (C2, C3)

Extend `packages/io/test/channel.test.ts` before optimizing. First characterize unchanged behavior. Add the new early-start expectation with the rewrite. Use `Future` gates, counters, and scoped fibers to force interleavings. Use timeouts only to detect hangs.

- Exercise deep reads and folds, effect failure and thrown callbacks, unpiped reads, early pull close, typed errors, defects, interruption, and an unrelated runnable fiber. Check finalizer order, counts, captured environments, and combined causes on both completion paths. Cover child yield, close, drain, separators, both pull strategies and long sequences of short children.
- Cover producer-first and consumer-first handoffs, multiple consumers, completion, failure and cancellation during waits. Check merge decisions, both merge strategies, bounded buffering, stalled consumers, sibling failure and scope shutdown.
- Hold the first mapped result while later ones finish or fail. Verify ordered output and cause delivery, no worker ref inheritance, empty input, `n = 1`, and maximum active work at larger `n`. Cover upstream failure during mapping, mapper defects, interruption while waiting for a permit or latch, and successful terminal delivery only after workers finish.
- With `n = 1`, take one result and stop pulling. Let the second worker finish and fill the queue. Observe the third mapper start before another take. Use a controlled scheduler or a producer progress barrier to verify that no fourth pull occurs until space opens. Resume and check order. Repeat with the third worker blocked and close the scope. Check worker cleanup, no further starts and prompt shutdown. Cover a pending completed offer too. Exercise the Stream caller and the existing uninterruptible-region tests.

## Comparison and acceptance (C1, C4)

Build the baseline with the suite but no production changes. Build the candidate with the identical suite. Follow the workspace README. Run five pairs of fresh processes on one idle machine, in order AB, BA, AB, BA, AB, where A is baseline and B is candidate. Each process runs the whole suite once. Save all ten JSON reports and revision IDs, Node version and flags, hardware, settings and case parameters. Reject mismatched inputs, missing cases, failed checks and invalid measurements. Do not discard slow runs.

For each case let `a[i]` and `b[i]` be the two positive `medianMs` values in pair `i`. Compute `d[i] = (b[i] - a[i]) / a[i]`, `m = median(a)` and `noise = median(abs(a[i] - m)) / m`. A gain requires at least four negative differences and `median(d) < -noise`. A regression requires at least four positive differences and `median(d) > noise`. Ties are neither. Report all other cases as inconclusive. A zero noise estimate still requires strict direction and four agreeing pairs.

Report the per-case values, direction counts, noise, and verdict with the raw reports. Keep only supported optimizations. If the required handle rewrite conflicts with the acceptance criteria, report the conflict rather than silently omit it. Require a gain in both groups and no regression in any case. Run `pnpm build`, then `pnpm build-pack && CI=1 pnpm --filter @fncts/io test run` before the final comparison. Do not declare success if checks fail or evidence is missing.
