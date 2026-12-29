# Tasks: Conc correctness and DataSource batching

Status: Planned. Do not start until approved. [Requirements](./requirements.md) · [Design](./design.md)

Follow the implementation order below. Keep all tasks unchecked until the corresponding assertions and checks pass.

- [x] 1. Build unchanged source and capture validated benchmark baselines
  - Build the unchanged workspace with `pnpm build`.
  - Design benchmark workloads covering fresh and cached representations, linear growth, branching, mapping, and indexed `collectWhile` on concatenated inputs.
  - Validate each workload on separate validation inputs against an ordinary array (contents, length, callback count and indices, output values). Exclude any incorrect or non-terminating baselines and record why.
  - Capture baseline measurements and variability only for correct, terminating workloads.
  - _Requirements: R9.1_

- [x] 2. Repair Conc storage, updates, balancing, construction, and append depth
  - In `packages/base/src/collection/immutable/Conc/definition.ts`:
    - Reuse `AtomicReference<number>` from `@fncts/base/internal/AtomicReference` (without modifying it) to add claimed-position counters to `AppendN`, `PrependN`, and `Update`.
    - On `AppendN.append` and `PrependN.prepend`, require a successful claim before writing shared storage; isolate byte-to-array conversions with an independent counter; on failed claim or full buffer, flush only visible entries into the tree and start a fresh buffer and counter.
    - On `Update`: search `get(n)` from `this.used - 1` down to `0` and return matching values directly (preserving `null`/`undefined`); honor destination offset `dest[n + index] = value` in `copyToArray`; include `Update` in `concrete`.
    - On `Update.update`: with remaining capacity, reuse shared buffers only after a successful claim and unchanged storage representation; on failed claim or byte-to-array conversion (even if a claim could succeed), copy visible indices and values into independent buffers, retain `this.conc`, append the entry, and initialize an independent counter to `this.used + 1`.
    - On `Update.update` full-buffer rollover (`used === UPDATE_BUFFER_SIZE`): if `this.length > 2 ** 32 - 1`, throw `RangeError` before materialization or mutation; otherwise materialize `this` (including pending updates) and start fresh buffers with 1 entry and counter `1`.
    - Add `concatDepth` (default `0`, incremented only by `Concat`) and switch `concat` balancing to use `concatDepth` while retaining `depth` for wrapper nesting.
    - In `AppendN`'s constructor, materialize `this.start` when `this.start.depth >= MAX_CONC_DEPTH` before computing `this.depth` (matching `PrependN`, `Update`, and `Slice`), covering both base `append` and `AppendN` flushes.
    - In `fromArray`, use `ByteChunk` only for `Uint8Array` (including Node `Buffer`); copy other `ArrayLike` inputs into `Chunk`.
  - _Requirements: R1, R2, R3, R4_

- [x] 3. Repair Conc traversal, bounds validation, and DataSource batching
  - In `packages/base/src/collection/immutable/Conc/api.ts`:
    - Replace `mapWithIndex` and remove its custom stack, frames, and array-like helpers. Return `_Empty` for empty inputs; for `length <= 2 ** 32 - 1`, allocate one array, fill via `forEach(0, ...)`, and wrap in `Chunk`; for `length > 2 ** 32 - 1`, iterate with an indexed loop over `self.get(i)` into `ConcBuilder`. Preserve callback order and exception propagation.
    - Replace `collectWhile` with an indexed loop over `as.get(i)` returning immediately on `Nothing`, preserving `Just(null)`, and avoiding materialization APIs.
    - In `chunksOf`, throw `RangeError` if `!Number.isFinite(n) || n < 1` (including on empty collections), otherwise floor `n` and pass to `splitAt`.
    - In `unsafeGet`, reject non-integer and out-of-range indices with `ArrayIndexOutOfBoundsError`; keep `get` catching exceptions and preserving `Just(undefined)`.
    - In `updateAt`, catch only `IndexOutOfBoundsError` and re-throw other errors (including `RangeError` from oversized full-buffer rollover).
  - In `packages/query/src/DataSource/definition.ts`:
    - Fix `batchN` wrapper's `identifier` getter to use `self.identifier` instead of `this.identifier`.
    - In `batchN.runAll`, reject `!Number.isFinite(n) || n < 1` via `IO.halt(new IllegalArgumentError(...))` while letting positive finite fractions reach `chunksOf(n)`.
    - Document that positive `Infinity` no longer means unlimited batching.
  - _Requirements: R5, R6, R7, R8_

- [x] 4. Add Conc and DataSource regression test suites
  - In `packages/base/test/collection/immutable/conc.test.ts`, add tests for:
    - Retained branches (`append`, `prepend`, `update`), cached materialization, byte conversion, nullable updates (`null`/`undefined`), copy offsets, non-byte typed arrays (`Uint16Array`, etc.), and buffer boundaries at 63/64/65 and 255/256/257.
    - Generated mixed operation sequences compared against ordinary arrays, including retained versions.
    - Oversized (`2³²`) non-byte collection built via shared concatenation: update at index `0`, branch parent at indices `1` and `2`, verify parent, both branches, unchanged indices, and original collection via indexed reads. Repeat for an ordinary collection and for byte-to-array conversion.
    - Oversized (`2³²`) full-buffer rollover: fill 256 visible entries (including duplicate-index updates and a full-buffer branch), assert next update (`unsafeUpdateAt` and `updateAt`) throws `RangeError` without materialization and leaves retained versions unchanged. Keep ordinary 255/256/257 rollover tests.
    - Oversized `Slice` whose first `collectWhile` callback returns `Nothing` without materialization; `collectWhile` returning `Just(null)`, another value, then `Nothing` with remaining elements (asserting output order and 3 invocations).
    - Oversized non-byte concatenated and updated collections mapped with a callback that asserts index `0` and expected value then throws a sentinel exception; assert exact sentinel propagates after 1 callback.
    - Non-append representation at `MAX_CONC_DEPTH` whose base `append` produces depth `< MAX_CONC_DEPTH` while preserving values.
    - Direct `chunksOf` calls with `0`, `-1`, `0.5`, `1.5`, `NaN`, `Infinity`, `-Infinity` on empty and non-empty collections, plus valid integer sizes, partial final chunks, and element order.
    - Direct `unsafeGet` and `get` across representations (including empty) with negative, fractional (`0.5`, `1.5`), `NaN`, infinite, out-of-range, and valid indices (including `Just(undefined)`).
  - Create `packages/query/test/dataSource.test.ts` following `packages/query/test/request.test.ts` conventions:
    - `batchN` returning an `IO` without synchronous throw for `0`, `-1`, `0.5`, `NaN`, `Infinity`, `-Infinity` (including empty requests), halting with `IllegalArgumentError` without invoking the underlying data source.
    - Valid integer and fractional (`1.5`) batching, including empty requests.
    - `source.batchN(2)` identifier, hashing, equality between equivalent wrappers, and `HashMap` insertion and lookup.
  - _Requirements: R1–R9_

- [x] 5. Run full validation and performance comparisons
  - Run `pnpm build`.
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base --filter @fncts/query test run` and verify all tests pass.
  - Re-run the validated benchmark workloads from task 1, compare before/after performance and variability, and pause for review if any meaningful slowdown appears.
  - _Requirements: R9_
