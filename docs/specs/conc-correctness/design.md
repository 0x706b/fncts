# Design: Conc correctness and DataSource batching

Status: Draft for review. [Requirements](./requirements.md) · [Tasks](./tasks.md)

## Overview

Fix all storage, tree-balancing, traversal, bounds-checking, and query-batching defects identified in [`docs/reviews/conc.md`](../../reviews/conc.md) and [`docs/designs/28-12-2026.conc-review.md`](../../designs/28-12-2026.conc-review.md) without changing public signatures, TypeScript Plus annotations, or external dependencies.

Affected files:
- `packages/base/src/collection/immutable/Conc/definition.ts`
- `packages/base/src/collection/immutable/Conc/api.ts`
- `packages/base/test/collection/immutable/conc.test.ts`
- `packages/query/src/DataSource/definition.ts`
- `packages/query/test/dataSource.test.ts` (new)

## Architecture

`Conc` is a persistent rope-like collection with nine internal node representations (`Empty`, `Singleton`, `Chunk`, `ByteChunk`, `Concat`, `AppendN`, `PrependN`, `Update`, `Slice`). Correctness depends on four invariants:

1. **Buffer ownership:** Mutable backing buffers (`AppendN`, `PrependN`, `Update`) are shared along a linear chain only when a monotonic `AtomicReference<number>` claim matches the node's visible count (`bufferUsed` / `used`). Any branch or storage conversion that cannot safely write in place isolates its storage.
2. **Tree balancing vs. wrapper depth:** `concatDepth` tracks `Concat` tree height exclusively so tree rotations in `concat` only ever inspect `Concat` children, while `depth` continues to bound wrapper nesting (`MAX_CONC_DEPTH = 256`).
3. **Uniform traversal and bounds:** `mapWithIndex` delegates to `forEach` (ordinary lengths) or indexed `get(i)` (lengths `> 2³² − 1`), `collectWhile` uses indexed `get(i)`, and `unsafeGet` enforces integer bounds before dispatching to node `get`.
4. **Query batching boundary:** `DataSource.batchN` captures `self.identifier` in its wrapper and validates `n` inside the returned `IO` before invoking `chunksOf(n)`.

## Components and Interfaces

### `Conc/definition.ts`

- **`ConcImplementation<A>`**
  - Add `readonly concatDepth: number = 0;` alongside `readonly depth: number = 0;`.
  - In `concat`: replace all `.depth` comparisons with `.concatDepth`.
  - In `append`: initialize `AppendN` with `new AtomicReference(1)` (depth guarding is enforced in `AppendN`'s constructor).
  - In `prepend`: initialize `PrependN` with `new AtomicReference(1)`.
  - In `update`: initialize `Update` with `new AtomicReference(1)`.
- **`Concat<A>`**
  - Compute `readonly concatDepth = 1 + Math.max(this.left.concatDepth, this.right.concatDepth);` in addition to `readonly depth = 1 + Math.max(this.left.depth, this.right.depth);`.
- **`AppendN<A>`**
  - Add `readonly bufferUsedRef: AtomicReference<number>` constructor parameter.
  - In the constructor, add `if (this.start.depth >= MAX_CONC_DEPTH) { this.start = reduceDepth(this.start); }` before computing `this.depth = this.start.depth + 1` (and use `reduceDepth` in `PrependN`, `Update`, and `Slice` constructors too). `reduceDepth` delegates to `compactOversized`, which peels mixed `Slice`, `Update`, `PrependN`, and `AppendN` wrapper chains in one pass (with memoized recursion only into deep `Concat` subtrees) and reassembles balanced `Concat` pieces without materializing child trees into a single backing array.
  - In `append(a)`:
    - Compute `const binary = this.binary && isByte(a);`.
    - If `this.bufferUsed < this.buffer.length`:
      - If `this.binary && !binary`: copy visible entries `0 .. this.bufferUsed - 1` into a fresh `Array(BUFFER_SIZE)`, write `a` at `this.bufferUsed`, and return `new AppendN(this.start, buffer, this.bufferUsed + 1, false, new AtomicReference(this.bufferUsed + 1))` without claiming the old `bufferUsedRef`.
      - Else if `this.bufferUsedRef.compareAndSet(this.bufferUsed, this.bufferUsed + 1)`: write `this.buffer[this.bufferUsed] = a` and return `new AppendN(this.start, this.buffer, this.bufferUsed + 1, binary, this.bufferUsedRef)`.
    - On full buffer or failed claim: flush only visible entries (`this.buffer instanceof Uint8Array ? this.buffer.subarray(0, this.bufferUsed) : this.buffer.slice(0, this.bufferUsed)`) via `fromArray`, concat onto `this.start`, allocate a fresh `BUFFER_SIZE` buffer with `a` at index `0`, and return `new AppendN(flushed, buffer, 1, binary, new AtomicReference(1))`.
- **`PrependN<A>`**
  - Add `readonly bufferUsedRef: AtomicReference<number>` constructor parameter.
  - Mirror `AppendN.append` in `prepend(a)`:
    - On byte-to-array conversion while capacity remains: copy visible entries `BUFFER_SIZE - this.bufferUsed .. BUFFER_SIZE - 1` into a fresh `Array(BUFFER_SIZE)`, write `a` at `BUFFER_SIZE - this.bufferUsed - 1`, and start `new AtomicReference(this.bufferUsed + 1)`.
    - On unchanged representation while capacity remains: require `this.bufferUsedRef.compareAndSet(this.bufferUsed, this.bufferUsed + 1)` before writing `this.buffer[BUFFER_SIZE - this.bufferUsed - 1] = a`.
    - On full buffer or failed claim: flush only visible entries (`subarray` / `slice` from `this.buffer.length - this.bufferUsed`) via `fromArray`, concat before `this.end`, allocate a fresh `BUFFER_SIZE` buffer with `a` at `BUFFER_SIZE - 1`, and start `new AtomicReference(1)`.
- **`Update<A>`**
  - Add `readonly usedRef: AtomicReference<number>` constructor parameter.
  - `get(n)`: loop `for (let j = this.used - 1; j >= 0; j--)`; if `this.bufferIndices[j] === n`, immediately `return this.bufferValues[j]`. Fall back to `this.conc.get(n)` only after the loop.
  - `copyToArray(n, dest)`: call `this.conc.copyToArray(n, dest)`, then for `i = 0 .. this.used - 1`, write `dest[n + this.bufferIndices[i]!] = this.bufferValues[i]!`.
  - `update(i, a)`:
    - Preserve existing bounds check `if (i < 0 || i >= this.length) throw new IndexOutOfBoundsError(...)`.
    - Compute `const binary = this.binary && isByte(a);`.
    - If `this.used < UPDATE_BUFFER_SIZE`:
      - If `!(this.binary && !binary)` AND `this.usedRef.compareAndSet(this.used, this.used + 1)`: write `this.bufferIndices[this.used] = i` and `this.bufferValues[this.used] = a`, return `new Update(this.conc, this.bufferIndices, this.bufferValues, this.used + 1, binary, this.usedRef)`.
      - Otherwise (byte-to-array conversion OR failed claim): allocate fresh `newIndices = Array<number>(UPDATE_BUFFER_SIZE)` and `newValues = binary ? alloc(UPDATE_BUFFER_SIZE) : Array<any>(UPDATE_BUFFER_SIZE)`, copy indices and values for `0 .. this.used - 1`, write `i` and `a` at `this.used`, and return `new Update(this.conc, newIndices, newValues, this.used + 1, binary, new AtomicReference(this.used + 1))`.
    - Else (`this.used >= UPDATE_BUFFER_SIZE`, full-buffer rollover):
      - If `this.length > MAX_ARRAY_LENGTH` (`2 ** 32 - 1`), throw `new RangeError(...)` before materialization or any mutation.
      - Materialize `this` (`this.materialize()`, which includes pending updates), allocate fresh `bufferIndices` and `bufferValues`, store `(i, a)` at slot `0`, and return `new Update(materialized, bufferIndices, bufferValues, 1, binary, new AtomicReference(1))`.
- **`concrete`**
  - Include `Update<A>` in the assertion union type.
- **`fromArray`**
  - Return `_Empty` when `array.length === 0`.
  - Return `new ByteChunk(array)` only when `array instanceof Uint8Array` (which includes Node `Buffer`).
  - Otherwise return `new Chunk(Array.from(array))`.

### `Conc/api.ts`

- **`mapWithIndex`**
  - Remove `mapArrayLike`, `mapArrayLikeReverse`, `DoneFrame`, `ConcatLeftFrame`, `ConcatRightFrame`, `AppendFrame`, `PrependFrame`, `Frame`, and unused imports (`Stack`, `Concat`, `BUFFER_SIZE`, `Singleton` if unused).
  - If `self.length === 0`, return `_Empty`.
  - If `self.length <= MAX_ARRAY_LENGTH` (`2 ** 32 - 1`): allocate `const out = new Array<B>(self.length);`, populate with `self.forEach(0, (i, a) => { out[i] = f(i, a); });`, and return `new Chunk(out)`.
  - If `self.length > MAX_ARRAY_LENGTH`: allocate `const out = builder<B>();`, iterate `for (let i = 0; i < self.length; i++) { out.append(f(i, self.get(i))); }`, and return `out.result()`.
- **`collectWhile`**
  - Replace the recursive switch/materialize implementation with an indexed loop over `as.get(i)` appending into `builder<B>()` while `f(as.get(i))` is `Just`, returning `out.result()` immediately on `Nothing`.
- **`chunksOf`**
  - Validate `if (!Number.isFinite(n) || n < 1) throw new RangeError(...)` before calling `chop`.
  - Compute `const size = Math.floor(n);` and pass `size` to `splitAt(size)`.
- **`unsafeGet`**
  - Validate `if (!Number.isInteger(n) || n < 0 || n >= self.length) throw new ArrayIndexOutOfBoundsError(...)` before calling `self.get(n)`.
  - `get` continues to delegate via `Maybe.tryCatch(() => as[n])`.
- **`updateAt`**
  - Narrow the `catch (e)` block so it returns `Nothing()` only when `e instanceof IndexOutOfBoundsError` and re-throws any other error (including `RangeError` from oversized full-buffer rollover).

### `DataSource/definition.ts`

- **`DataSource.batchN(n)`**
  - Update JSDoc to note that `n` must be a finite number of at least `1` and that positive `Infinity` no longer means unlimited batching.
  - Fix the wrapper's `identifier` getter to return `` `${self.identifier}.batchN(${n})` ``.
  - In `runAll`, validate `if (!Number.isFinite(n) || n < 1)` and return `IO.halt(new IllegalArgumentError("n must be a finite number of at least 1", "DataSource.batchN"))`. Positive finite numbers `>= 1` (including fractions such as `1.5`) continue to reach `chunksOf(n)`.

## Data Models

- `MAX_ARRAY_LENGTH = 2 ** 32 - 1` (`0xffff_ffff`): maximum JS array length; boundary between single-array materialization/mapping and oversized handling.
- `AtomicReference<number>` from `@fncts/base/internal/AtomicReference`: reused unchanged for `AppendN.bufferUsedRef`, `PrependN.bufferUsedRef`, and `Update.usedRef`.
- `concatDepth: number`: non-negative integer height of the `Concat` tree; `0` for all non-`Concat` nodes.
- `depth: number`: non-negative integer wrapper nesting depth bounded by `MAX_CONC_DEPTH = 256`.

## Decisions

### Decision 1: Claimed-position ownership with `AtomicReference<number>` (R1)
**Context:** Shared mutable buffers in `AppendN`, `PrependN`, and `Update` silently corrupt sibling branches.
**Options Considered:**
1. Copy buffer on every operation — Pros: trivially immutable / Cons: `O(N)` per append/update, defeats buffer amortization.
2. ZIO claimed-position ownership via `AtomicReference<number>` — Pros: `O(1)` linear growth, safe branching, reuses existing `AtomicReference` / Cons: requires careful isolation on failed claims and byte-to-array conversions.
**Decision:** Option 2.
**Rationale:** Preserves amortized `O(1)` performance for linear usage while guaranteeing immutability on branches.

### Decision 2: Copy-on-branch for `Update` with remaining capacity vs. `RangeError` on oversized rollover (R1, R2)
**Context:** Flushing an `Update` node requires materializing the underlying `conc`, which fails or overflows JS array limits for collections longer than `2³² − 1`.
**Options Considered:**
1. Flush `Update` to array on every failed claim — Pros: mirrors `AppendN` / Cons: `O(N)` on every branch and impossible for oversized collections.
2. Copy only visible update entries (up to 256) on failed claim or byte-to-array conversion, keeping `this.conc`; materialize only on full-buffer rollover when `length <= 2³² − 1`, and throw `RangeError` before materialization when `length > 2³² − 1`.
**Decision:** Option 2.
**Rationale:** Keeps update branching bounded at `O(UPDATE_BUFFER_SIZE)` and supports branching on oversized collections while making oversized full-buffer rollover fail cleanly and predictably.

### Decision 3: Dual-path `mapWithIndex` (R5)
**Context:** The custom stack-based `mapWithIndex` hangs on `ByteChunk`/`Update` and drops index increments on `AppendN`.
**Options Considered:**
1. Patch the custom stack traversal — Pros: avoids array allocation / Cons: duplicates traversal logic for every node type.
2. Single-array allocation + `forEach` for `length <= 2³² − 1`, with an indexed `get(i)` + `ConcBuilder` fallback for `length > 2³² − 1`.
**Decision:** Option 2.
**Rationale:** Eliminates ~140 lines of duplicate traversal code, stays fast for ordinary collections, and avoids `Update.forEach` materialization on oversized collections.

## Error Handling

- `Update.update` on a full buffer (`used === 256`) with `length > 2³² − 1`: throws `RangeError` before materialization or mutation. `updateAt` catches only `IndexOutOfBoundsError` and re-throws `RangeError`.
- `chunksOf` with non-finite or `< 1` size: throws `RangeError` synchronously (including on empty collections).
- `unsafeGet` with non-integer or out-of-range index: throws `ArrayIndexOutOfBoundsError`; `get` catches it and returns `Nothing()`.
- `DataSource.batchN(n).runAll` with non-finite or `< 1` size: returns an `IO` halting with `IllegalArgumentError` without throwing synchronously or calling the underlying data source.
- Callback exceptions in `mapWithIndex` and `collectWhile`: propagate untouched.

## Testing Strategy

1. **Pre-change baseline validation & benchmarking:** Build unchanged source, validate proposed benchmark workloads against ordinary arrays (excluding and reporting broken/non-terminating baselines), and capture baseline timings on separate inputs.
2. **Unit & regression tests (`packages/base/test/collection/immutable/conc.test.ts`):**
   - Branching on `append`, `prepend`, and `update` (ordinary, oversized `2³²`, and byte-to-array conversion), cached materialization, nullable updates (`null`, `undefined`), copy offsets, and boundaries at 63/64/65 and 255/256/257.
   - Oversized (`2³²`) full-buffer rollover (256 visible entries, duplicate indices, full-buffer branch) throwing `RangeError` via both `unsafeUpdateAt` and `updateAt` without materialization or state mutation.
   - Oversized `Slice` short-circuiting on `collectWhile` returning `Nothing` on first element; `collectWhile` with `Just(null)` -> `Just(v)` -> `Nothing` asserting 3 invocations.
   - Oversized non-byte concatenated and updated collections in `mapWithIndex` throwing a sentinel on index `0` and propagating the exact sentinel after 1 callback.
   - Non-append representation at `MAX_CONC_DEPTH` appended via base `append` producing depth `< MAX_CONC_DEPTH` and preserving values.
   - `chunksOf` with `0`, `-1`, `0.5`, `1.5`, `NaN`, `Infinity`, `-Infinity` on empty and non-empty collections, plus valid integer sizes and partial final chunks.
   - `unsafeGet` and `get` across representations (including empty) with negative, fractional (`0.5`, `1.5`), `NaN`, infinite, out-of-range, and valid indices (including `Just(undefined)`).
   - Generated mixed operation sequences compared against ordinary arrays, including retained versions.
3. **Query tests (`packages/query/test/dataSource.test.ts`):**
   - `batchN` invalid sizes (`0`, `-1`, `0.5`, `NaN`, `Infinity`, `-Infinity`) including empty requests: no synchronous throw, `IO` halts with `IllegalArgumentError`, underlying source not invoked.
   - Valid integer and fractional (`1.5`) batching, including empty requests.
   - `source.batchN(2)` identifier, hashing, equality between equivalent wrappers, and `HashMap` insertion/lookup.
4. **Post-change validation:** Run `pnpm build`, `pnpm build-pack && CI=1 pnpm --filter @fncts/base --filter @fncts/query test run`, and compare benchmarks (fresh vs. cached, linear growth, branching, mapping, indexed `collectWhile`), reporting variability and pausing if a meaningful slowdown appears.
