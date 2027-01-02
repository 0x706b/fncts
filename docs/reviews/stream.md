What this change does: The fncts `Stream` implementation ports ZIO's `ZStream` to TypeScript, using `Channel`, `IO`, and `Conc` for execution and buffering. I reviewed it against the latest upstream `series/2.x` branch, including the operations ZIO has moved into `ZPipeline`.

**Upstream reference:** [`zio/zio@c2f7b147`](https://github.com/zio/zio/commit/c2f7b147b64bb6b7459423da84975fe918cd2367)
— [ZStream.scala](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala) · [ZPipeline.scala](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZPipeline.scala)

I found **11 correctness issues and 2 additional findings**. Several produce incorrect results with just two elements. I assumed streams must support repeated execution, concurrent consumers, arbitrary chunk boundaries, and unbounded input.

All local paths below are relative to `packages/io/src/Stream/`. This report preserves the original review and its pre-fix line references.

## Must fix

### 1. `fromIterable` emits elements that do not exist

`api.ts:1713–1727` · [ZIO:5411–5425](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L5411-L5425)

- **What this is:** Converts an iterable into chunks of up to `maxChunkSize` elements.
- **Problem:** It allocates a full array but never trims the unused slots before emitting it. `Conc.from` preserves those slots.
- **Fix:** Set `out.length = count` before constructing the `Conc`.
- **If we skip it:** A two-element iterable with the default chunk size emits 4,094 additional `undefined` values. Downstream code receives values outside its declared type.

**Reproduced:**

```ts
Stream.fromIterable([1, 2], 3).runCollect
```

Expected: `[1, 2]`  
Actual: `[1, 2, undefined]`

### 2. `zipWith` reuses elements it has already consumed

`api/zipWithChunks.ts:75–79` · [ZIO:4755–4770](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L4755-L4770)

- **What this is:** After combining two chunks, `zipWithChunks` saves any unmatched elements for the next pull.
- **Problem:** `handleSuccess` ignores the returned leftovers, `l` and `r`. It saves the original input chunks instead.
- **Fix:** Use `l` and `r` in both the emptiness checks and state constructors. The equivalent implementation in `api/zipAllWith.ts:133–137` already does this correctly.
- **If we skip it:** Zipping streams produces duplicate values and loses others. The result depends on how the inputs are chunked.

**Reproduced** with singleton chunks and addition:

| Left | Right | Expected | Actual |
|---|---|---|---|
| `[1, 2]` | `[10, 20]` | `[11, 22]` | `[11, 12]` |

### 3. `zipWithLatest` discards every nonempty chunk

`api.ts:3592–3594` · [ZIO:4595–4596](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L4595-L4596)

- **What this is:** `pullNonEmpty` finds the next chunk containing a value from each stream.
- **Problem:** The condition is reversed. It retries when the chunk is nonempty and returns when it is empty.
- **Fix:** Replace `chunk.isNonEmpty` with `chunk.isEmpty`.
- **If we skip it:** Finite streams can produce no output. Infinite streams can keep pulling forever without emitting anything. Empty chunks can reach `unsafeGet(-1)`.

**Reproduced:** Combining `[1]` and `[2]` with addition returns `[]` instead of `[3]`.

### 4. `rechunk` shares mutable state between executions

`api.ts:2636–2658` · [ZPipeline:2403–2406](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZPipeline.scala#L2403-L2406)

- **What this is:** `Rechunker` holds elements until it has enough to emit the requested chunk size.
- **Problem:** The port constructs one mutable `Rechunker` when the stream is defined. ZIO constructs a fresh one for each execution.
- **Fix:** Allocate the `Rechunker` inside `Stream.defer` or `Channel.defer`.
- **If we skip it:** Running the same stream twice can duplicate elements. Concurrent executions can mix their data.

**Reproduced:**

```ts
const stream = Stream.fromIterable([1], 1).rechunk(2);
```

| Execution | Expected | Actual |
|---|---|---|
| First | `[1]` | `[1]` |
| Second | `[1]` | `[1, 1]` |

Resetting the builder after emission alone would not fix concurrent execution.

### 5. `rechunk(0)` buffers indefinitely

`api.ts:2636–2647` · [ZPipeline:2403–2406](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZPipeline.scala#L2403-L2406)

- **What this is:** ZIO treats chunk sizes below one as one.
- **Problem:** The port increments `pos` before checking whether it equals `n`. It can never equal zero or a negative number.
- **Fix:** Normalize the target with `Math.max(n, 1)` before constructing the rechunker. Use the normalized value throughout. Reject noninteger sizes as `take` already does.
- **If we skip it:** An unbounded stream with an invalid target grows its buffer without limit and never emits.

**Reproduced:** `rechunk(0)` on `[1, 2]` produces `[[1, 2]]` instead of `[[1], [2]]`.

### 6. `sliding` throws for valid window sizes

`api.ts:2968–2978` · [ZIO:3695–3707](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L3695-L3707)

- **What this is:** Calculates the number of complete windows before allocating the output array.
- **Problem:** Scala performs integer division here. JavaScript does not. Four elements, a window size of three, and a step of two produce an array length of `1.5`.
- **Fix:** Use `Math.floor((length - chunkSize) / stepSize) + 1`, or append windows to an initially empty array.
- **If we skip it:** Ordinary inputs terminate the stream with a `RangeError`.

**Reproduced:** `sliding(3, 2)` over a single chunk `[1, 2, 3, 4]` throws `RangeError: Invalid array length`.

### 7. `sliding` loses gaps across chunk boundaries

`api.ts:2968–2993` · [ZIO:3692–3710](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L3692-L3710)

- **What this is:** When the step is larger than the window, the stream must skip elements between windows.
- **Problem:** The port drops elements from the current chunk but forgets how many still need to be skipped from subsequent chunks. Upstream explicitly tracks this as `skip`.
- **Fix:** Port the upstream `skip` state through `slidingChunk` and `sliding`.
- **If we skip it:** The same sequence produces different windows depending on its input chunk boundaries.

**Reproduced** with `sliding(2, 4)`:

| Input chunks | Result |
|---|---|
| Input | `[[1, 2], [3, 4], [5, 6]]` |
| Expected | `[[1, 2], [5, 6]]` |
| Actual | `[[1, 2], [3, 4], [5, 6]]` |

### 8. `distributedWith` creates an extra queue and reverses the queue order

`api.ts:1040–1045` · [ZIO:1208–1215](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L1208-L1215)

- **What this is:** Creates `n` queues and lets a callback choose which queue indices receive each element.
- **Problem:** `Conc.range(0, n)` includes `n`, unlike Scala's exclusive `Range(0, n)`. The subsequent right fold appends queues instead of prepending them, reversing their order.
- **Fix:** Generate exactly `n` indices and replace `queues.append(queue)` with `queues.prepend(queue)`.
- **If we skip it:** Elements go to the wrong consumer. An unexpected queue can also fill up and block the producer when nobody reads it.

**Reproduced:** Requesting two queues and selecting index zero returned three queues. Only the third received the value.

### 9. Empty chunks produce false aggregation results

`api.ts:121–133,182–183` · [ZIO:260–278](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L260-L278)

- **What this is:** `aggregateAsyncWithinEither` tracks whether a sink has consumed any input before emitting its result.
- **Problem:** The producer forwards empty chunks. The consumer then marks the sink as having consumed input, even though it received no elements. Upstream skips empty chunks.
- **Fix:** Return `handoffProducer` immediately when `_in.isEmpty`. Only offer nonempty chunks.
- **If we skip it:** Filtering out every element can still produce an empty aggregate.

**Reproduced:** A stream filtered with `() => false`, followed by `aggregateAsync` with a collecting sink, emitted one empty collection instead of no collections.

### 10. An aggregation timeout before the first element is forgotten

`api.ts:133–145,194–207` · [ZIO:277–296](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L277-L296)

- **What this is:** A scheduled aggregation must finish its current batch when its time limit expires.
- **Problem:** If the timeout arrives before any input, the consumer continues waiting. Once the first chunk arrives, it continues reading instead of finishing that batch. Meanwhile, the schedule handler is waiting for the sink to finish.
- **Fix:** Port upstream's `endAfterEmit` state. When a timeout arrives before input, finish the sink immediately after the next nonempty chunk.
- **If we skip it:** A collecting sink on a sparse, never-ending stream can wait indefinitely despite its configured timeout.

For example, let the timeout expire, emit one element, then leave the source open and idle. The port has no remaining timer to finish that aggregation.

### 11. `throttleEnforceIO` charges for rejected chunks

`api.ts:3300–3312` · [ZPipeline:2791–2816](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZPipeline.scala#L2791-L2816)

- **What this is:** The throttle maintains a budget of tokens. A chunk consumes tokens only when the stream accepts it.
- **Problem:** Both branches subtract the chunk's weight. A rejected chunk can therefore create a negative balance. The next calculation treats a negative balance as a full budget.
- **Fix:** On rejection, recurse with the original `tokens` and `timestamp`, as upstream does.
- **If we skip it:** The throttle can accidentally allow excess traffic.

For a budget of one token, three immediate chunks costing one token each should yield only the first. The current arithmetic accepts the first, rejects the second, then restores the budget for the third.

## Should fix

### 12. `mapAccumIO` reverses the state and output convention

`api.ts:2073–2079,2103–2126` · [ZIO:2088–2112](https://github.com/zio/zio/blob/c2f7b147b64bb6b7459423da84975fe918cd2367/streams/shared/src/main/scala/zio/stream/ZStream.scala#L2088-L2112)

- **What this is:** Both operations transform elements while carrying state from one element to the next.
- **Problem:** Local `mapAccum` expects `[state, output]`, but `mapAccumIO` expects `[output, state]`. ZIO uses `[state, output]` for both. When both values have the same type, the compiler cannot catch an accidental reversal.
- **Fix:** If upstream compatibility is intended, align `mapAccumIO` with `mapAccum` and update `scanReduceIO` at `api.ts:2939–2943` accordingly.
- **If we skip it:** Replacing a pure stateful transformation with an effectful one can silently change its results.

This is a public API compatibility decision, not an internal implementation error. Existing callers following the current fncts signature would need migration.

### 13. The Stream operations lack focused regression tests

`packages/io/test/`

- **What this is:** Stream tests should verify the emitted values, failures, execution independence, and behavior across chunk boundaries.
- **Problem:** I found Stream-related coverage in `channel.test.ts`, primarily for concurrent mapping, but no dedicated Stream suite covering the cases above.
- **Fix:** Add `packages/io/test/stream.test.ts` using the existing IO test conventions. Start with the failing examples in this report.
- **If we skip it:** Future ports can compile successfully while silently changing which values a stream emits.

The highest-value test is **chunk-boundary independence**: run the same logical input with different chunk layouts and compare the results for operations whose semantics are element-based.

## Validation

I ran targeted runtime probes against the existing compiled fncts package, in addition to comparing the source implementations.

| Operation | Result |
|---|---|
| `fromIterable` | Reproduced extra values |
| `zipWith` | Reproduced incorrect pairing |
| `zipWithLatest` | Reproduced missing output |
| `rechunk` repeated execution | Reproduced duplicated values |
| `rechunk(0)` | Reproduced incorrect chunks |
| `sliding` fractional array length | Reproduced exception |
| `sliding` across gaps | Reproduced incorrect windows |
| `distributedWith` | Reproduced incorrect count and routing |
| `aggregateAsync` empty input chunks | Reproduced false aggregate |
| Aggregation timeout | Source comparison |
| `throttleEnforceIO` | Source comparison; runtime probe blocked by a separate execution error |

The distinction matters here: some findings are straightforward translation mistakes, such as JavaScript division and inclusive ranges. Others are upstream fixes that the port has not incorporated, particularly the additional state in `sliding` and asynchronous aggregation.

**Verdict: fix 1–11 first.**

No code changed during the review. The working tree was clean when the review completed.

**Not checked:** A fresh build, the full test suite, exhaustive equivalence of every Stream operator, and concurrency stress tests. Runtime probes used the existing compiled artifacts.
