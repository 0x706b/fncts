# Requirements: Channel performance

As a Channel user, I want sequential and concurrent pipelines to finish faster on a single JavaScript thread without changing how they produce output, suspend, fail, or release resources.

## C1. Measure real work

1. Before changing Channel, maintainers shall use the [benchmark workspace](../benchmark-workspace/design.md) to measure and profile the unchanged implementation with the same suite that will measure the candidate.
2. The sequential group shall cover shallow and deep `pipeTo`, `toPull`, `concatMap` with short children, and nested finalizers. The concurrent group shall cover async input handoffs, `mergeWith`, bounded `mergeAllWith`, and ordered `mapOutConcurrentIO` with immediate and suspended work.
3. Each invocation shall process a fixed input, await completion and cleanup, and supply results for validation outside the timer. If work is missing, duplicated, out of order where order matters, or incomplete, the comparison shall be invalid.

## C2. Preserve executor behavior

1. When a pipeline runs or a caller pulls from it, the executor shall preserve emitted values, terminal values, typed failures, defects, interruption causes, and the timing of lazy callbacks relative to effects.
2. When reads or continuations nest deeply, the executor shall remain stack safe. When execution suspends, it shall preserve opportunities for other fibers to run and for interruption to take effect.
3. When children yield, close, or drain, the executor shall preserve pull strategies, separators, result combination, and parent and child exits.
4. On success, failure, early scope close, or interruption, finalizers shall run exactly once in the existing order and environment. Cleanup shall preserve failure causes and release completed child state when it is no longer needed.

## C3. Preserve concurrent behavior

1. When a producer or consumer waits, async input shall preserve backpressure, consumer order, one delivery per element, and terminal notification of waiting and later consumers.
2. When mapping or merging, the operators shall preserve configured concurrency and queue capacity, ordering guarantees, merge decisions, cancellation policies, and error propagation. The early start in C3.4 is the only approved change to backpressure.
3. If a pipeline fails, a scope closes, or a fiber is interrupted, the change shall not strand a waiter or worker, lose a wakeup, or leak a permit or resource.
4. For positive concurrency `n`, `mapOutConcurrentIO` shall start a worker under a permit before it offers that worker's fiber handle to the FIFO queue of capacity `n`. If the queue is full, one additional mapper can start before the offer completes. The producer shall not pull again while the offer is pending. At most `n` mappers shall run at once. This applies to `Stream.mapIOConcurrently` too.
5. The consumer shall await handles in input order and replay worker exits without inheriting worker fiber-local changes. The implementation shall remove the per-element result future. It shall handle shutdown even if the producer has not yet queued the handle.
6. Apart from this ordered mapping rewrite and the approved `IO.withChildren` fix, the refactor shall preserve current coordination protocols. The `IO.withChildren` exception attaches `.supervised(supervisor)` using `Supervisor.track(true)` (matching `IO.ensuringChildren`) so `mergeAllWith` child cleanup works; paired benchmark comparisons should account for this change. It shall preserve public signatures, leave the rest of the shared IO runtime unchanged, and not adopt other ZIO behavior changes.

## C4. Decide from paired measurements

1. For each case, maintainers shall compare five alternating baseline and candidate pairs in fresh Node processes under identical conditions. A change shall count only if at least four pairs agree on its direction and the magnitude of the median relative change exceeds the baseline's relative median absolute deviation.
2. To accept the refactor, maintainers shall show at least one qualifying latency decrease in each group, no qualifying increase in any case, and passing correctness checks.
3. If a group lacks a gain, a case regresses, or evidence is incomplete, maintainers shall report the shortfall and withhold acceptance. They shall preserve raw results and identify inconclusive cases.

See [design](design.md) for the comparison formula and compatibility checks and [tasks](tasks.md) for their order.
