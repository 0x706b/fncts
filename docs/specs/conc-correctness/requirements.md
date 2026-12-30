# Requirements: Conc correctness and DataSource batching

Status: Draft for review. This spec does not authorize implementation.

[Design](./design.md) · [Tasks](./tasks.md)

## Scope

Repair findings 1–14 in [`docs/reviews/conc.md`](../../reviews/conc.md), add the append-depth guard, and address the design review requirements captured in [`docs/designs/28-12-2026.conc-review.md`](../../designs/28-12-2026.conc-review.md).

Preserve all public signatures, TypeScript Plus annotations, and borrowing of caller-owned `Uint8Array` buffers. Reuse `AtomicReference<number>` without modifying it. Unrelated collection fixes and new dependencies are out of scope.

## R1. Immutable branching and buffer ownership (finding 1)

As a `Conc` user, I want appending, prepending, and updating to leave all previously created collections unchanged, even when branching from a shared parent.

1. WHEN two or more `append` operations branch from the same `Conc` THEN every retained parent and sibling SHALL preserve its original elements and length.
2. WHEN two or more `prepend` operations branch from the same `Conc` THEN every retained parent and sibling SHALL preserve its original elements and length.
3. WHEN two or more `unsafeUpdateAt` or `updateAt` operations branch from the same `Conc` while update buffer capacity remains THEN every retained parent and sibling SHALL preserve its original elements and length.
4. WHEN an append or prepend buffer with remaining capacity converts from byte storage to array storage THEN the operation SHALL copy only its visible entries into a fresh array buffer with an independent counter without mutating the shared counter; WHEN an append or prepend buffer otherwise fails to claim the next shared slot or reaches `BUFFER_SIZE` THEN the operation SHALL flush only its visible entries into the tree and start a fresh buffer and counter.
5. WHEN an update buffer with remaining capacity fails to claim the next shared slot OR converts from byte storage to array storage THEN the operation SHALL copy only the visible update indices and values into independent buffers, retain the same underlying `conc`, append the new entry, and initialize an independent counter to the new used count.
6. WHEN a byte-to-array update conversion occurs THEN it SHALL copy both update buffers and start an independent counter even if a claim on the shared counter would succeed.
7. WHEN an ordinary or oversized (length `> 2³² − 1`) collection branches an update buffer while capacity remains THEN R1.3 and R1.5 SHALL apply without materializing the collection.

## R2. Update buffer semantics and rollover (findings 6, 7, 8, 9)

As a `Conc` user, I want indexed updates to preserve every prior update, support nullable values, copy accurately at destination offsets, and behave deterministically at full-buffer rollover.

1. WHEN `Update.get` searches pending updates THEN it SHALL search downward from `used - 1` to `0` so updates written by newer sibling or child collections are never visible to older collections.
2. WHEN `Update.get` finds a matching index THEN it SHALL return the buffered value directly, preserving `null` and `undefined` values instead of falling back to the underlying `conc`.
3. WHEN `Update.copyToArray` writes into a destination array at offset `n` THEN it SHALL write each pending update to `dest[n + index]` rather than `dest[index]`.
4. WHEN an update buffer is full (`used === UPDATE_BUFFER_SIZE`) AND `length <= 2³² − 1` THEN the next update SHALL materialize the current collection including all pending updates, and start fresh update buffers with the new entry and a counter of `1`.
5. WHEN an update buffer is full (`used === UPDATE_BUFFER_SIZE`) AND `length > 2³² − 1` THEN the next update (`unsafeUpdateAt` or `updateAt`) SHALL throw `RangeError` before materialization and without mutating any shared state; `updateAt` SHALL only catch `IndexOutOfBoundsError` to return `Nothing`.
6. WHEN duplicate-index updates occur or a partially used update buffer is copied during branching THEN every update SHALL consume a buffer entry and copying SHALL preserve the visible used count rather than resetting the rollover limit.
7. WHEN `concrete` narrows a `Conc` THEN its union type SHALL include `Update`.

## R3. Concatenation balancing and wrapper depth guard (finding 2)

As a `Conc` user, I want concatenation and repeated appending to preserve all elements and avoid unbounded wrapper nesting.

1. WHEN concatenating collections that include non-`Concat` wrappers (`AppendN`, `PrependN`, `Update`, `Slice`) THEN balancing SHALL use `concatDepth` (incremented only by `Concat`) so non-`Concat` nodes are never rotated or dropped.
2. WHEN concatenating any two collections THEN the result SHALL preserve all elements in order from left to right.
3. WHEN an `AppendN` wrapper is constructed over a collection whose wrapper `depth` is at or above `MAX_CONC_DEPTH` (including via base `append` or an `AppendN` flush) THEN `AppendN` SHALL compact its `start` input's wrapper chain without flattening large or shared child trees into a single backing array, producing a resulting depth below `MAX_CONC_DEPTH` while preserving all elements.

## R4. Byte storage construction (finding 12)

As a `Conc` user, I want non-byte typed arrays to preserve numeric precision.

1. WHEN `fromArray` receives a `Uint8Array` (including a Node `Buffer`) THEN it SHALL borrow it in a `ByteChunk`.
2. WHEN `fromArray` receives any other `ArrayLike` input (including `Uint16Array`, `Int32Array`, `Float64Array`, and ordinary arrays) THEN it SHALL copy the elements into a `Chunk` rather than a `ByteChunk`.
3. WHEN `fromArray` receives an empty input THEN it SHALL return the canonical empty collection.

## R5. Mapping traversal (findings 3, 11, 13)

As a `Conc` user, I want `map` and `mapWithIndex` to terminate on every representation, pass accurate indices, and not impose an artificial single-array length limit.

1. WHEN `mapWithIndex` is called on an empty collection THEN it SHALL return the canonical empty collection without invoking the callback.
2. WHEN `mapWithIndex` is called on any non-empty representation (including `ByteChunk`, `Update`, `AppendN`, `PrependN`, `Slice`, `Concat`, `Singleton`, and `Chunk`) with `length <= 2³² − 1` THEN it SHALL invoke the callback in index order `0 .. length - 1`, allocate one result array filled via `forEachWithIndex`, and wrap it directly in `Chunk`.
3. WHEN `mapWithIndex` is called on a collection with `length > 2³² − 1` THEN it SHALL iterate with an indexed loop over internal `get(i)` into a `ConcBuilder` (without calling `forEachWithIndex` or materializing the input).
4. WHEN the mapping callback throws an exception on either path THEN `mapWithIndex` SHALL propagate that exact exception without masking it behind a materialization or array-length error.

## R6. Short-circuiting `collectWhile` (finding 5)

As a `Conc` user, I want `collectWhile` to work on all representations and stop immediately on `Nothing` without materializing the collection.

1. WHEN `collectWhile` is called on any representation (including `Empty`, `ByteChunk`, `Update`, and oversized `Slice`) THEN it SHALL iterate with an indexed loop over internal `get(i)` without calling materialization APIs.
2. WHEN the callback returns `Nothing` THEN `collectWhile` SHALL return immediately without invoking the callback for subsequent elements.
3. WHEN the callback returns `Just(null)` THEN `collectWhile` SHALL include `null` in the output and continue iterating.

## R7. Bounds validation for `unsafeGet`, `get`, and `chunksOf` (findings 4, 10)

As a `Conc` user, I want invalid indices and invalid chunk sizes to fail predictably instead of leaking elements or looping forever.

1. WHEN `unsafeGet` is called with a non-integer index (including `0.5`, `1.5`, `NaN`, `Infinity`, `-Infinity`) or an out-of-range index (`< 0` or `>= length`) on any representation (including `Empty` and `Slice`) THEN it SHALL throw `ArrayIndexOutOfBoundsError`.
2. WHEN `get` is called with any invalid index rejected by `unsafeGet` THEN it SHALL return `Nothing`.
3. WHEN `get` is called with a valid integer index storing `undefined` THEN it SHALL return `Just(undefined)`.
4. WHEN `chunksOf` is called with a positive finite size `n >= 1` THEN it SHALL floor `n` to an integer chunk size and split the collection into chunks of that size (with a smaller final chunk when needed), preserving element order.
5. WHEN `chunksOf` is called with a non-positive size (`0`, `-1`), a positive fraction below `1` (`0.5`), or a non-finite size (`NaN`, `Infinity`, `-Infinity`) THEN it SHALL throw `RangeError` on both empty and non-empty collections.

## R8. DataSource `batchN` validation and identifier access

As a `@fncts/query` user, I want batched data sources to validate batch sizes within the `IO` error channel and support identifier access, hashing, and equality without infinite recursion.

1. WHEN `source.batchN(n)` is inspected for `identifier`, hashed via `Hashable`, compared via `Equatable`, or used as a `HashMap` key THEN `identifier` SHALL return `${self.identifier}.batchN(${n})` using the captured `self` rather than recursing on `this.identifier`.
2. WHEN `source.batchN(n).runAll(requests)` is called with `n` non-finite (`NaN`, `Infinity`, `-Infinity`) or `n < 1` (`0`, `-1`, `0.5`) — including on empty requests — THEN `batchN` SHALL return an `IO` without throwing synchronously, and running that `IO` SHALL halt with `IllegalArgumentError` without invoking the underlying `DataSource`.
3. WHEN `source.batchN(n).runAll(requests)` is called with a positive finite `n >= 1` (including fractional values such as `1.5`) THEN it SHALL forward chunked requests via `chunksOf(n)` to the underlying `DataSource`, including for empty requests.
4. WHEN reading `DataSource.batchN` documentation THEN it SHALL state that positive `Infinity` is rejected rather than meaning unlimited batching.

## R9. Regression testing and baseline verification (finding 14)

As a maintainer, I want comprehensive regression tests and validated benchmark baselines so representation interactions and performance regressions are caught early.

1. WHEN benchmarking before and after changes THEN each workload SHALL first be validated against an ordinary array for length, contents, callback count/indices, and output values on separate inputs; incorrect or non-terminating baselines SHALL be excluded and reported.
2. WHEN the test suites for `@fncts/base` and `@fncts/query` run THEN they SHALL cover all scenarios in R1–R8, including buffer boundaries (63/64/65 and 255/256/257), oversized (`2³²`) branching/rollover/short-circuiting/mapping, mixed generated operations against ordinary arrays, `chunksOf` and `unsafeGet`/`get` edge cases, and `DataSource.batchN` validation and `HashMap` key usage.

## Limits

- Full-buffer rollover on collections longer than `2³² − 1` is explicitly unsupported and throws `RangeError`.
- The oversized mapping fallback removes the single-array length limit (`2³² − 1`), not ordinary heap memory limits.
- Positive `Infinity` in `DataSource.batchN` is no longer accepted as unlimited batching.
- Public signatures, TypeScript Plus annotations, `AtomicReference`, and caller-owned `Uint8Array` borrowing remain unchanged.
