# Requirements: Mutable collections review fixes

Status: Planned. This specification does not authorize implementation.

[Design](./design.md) · [Tasks](./tasks.md)

## Scope

This specification covers all seven findings in [mutable-collections.md](../../reviews/mutable-collections.md) and protects `ListBuffer.unsafeTail` from later buffer mutations. The affected source modules live in `packages/base/src/collection/mutable/`: `ListBuffer.ts`, `Queue.ts`, `ArrayDeque.ts`, `HashMap.ts`, `HashSet.ts`, and `internal.ts`.

## User Roles

- Collection caller: Code in `@fncts/base`, `@fncts/io`, `@fncts/cache`, or downstream packages that constructs, mutates, or iterates these mutable collections.
- Maintainer: A developer who updates or tests `packages/base/src/collection/mutable/` and relies on shared helpers and regression tests.

## R1. `ListBuffer` immutability after export (finding 1, extended to `unsafeTail`)

As a collection caller, I want any `List` returned from `ListBuffer.toList` or `ListBuffer.unsafeTail` to stay unchanged after later buffer mutations.

1. WHEN a caller reads `ListBuffer.toList` on a non-empty buffer and then calls `append` or `insert` THEN the previously returned `List` SHALL retain its exact elements and length.
2. WHEN a caller reads `ListBuffer.unsafeTail` on a buffer with `length > 1` and then calls `append` or `insert` THEN the previously returned tail `List` SHALL retain its exact elements and length.
3. WHEN a caller reads `ListBuffer.toList` on a non-empty buffer, calls `unsafeTail` while `length === 1`, and then calls `append` or `insert` THEN the `List` returned by `toList` SHALL retain its exact elements and length.
4. WHEN a caller reads `ListBuffer.toList` on a buffer with `length > 1`, calls `unprepend`, and then calls `append` or `insert` THEN the previously returned `List` SHALL retain its exact elements and length.
5. WHEN a caller reads `ListBuffer.toList` on a buffer and then calls `prepend` or `insert(0, elem)` THEN the previously returned `List` SHALL retain its exact elements and length, and the buffer SHALL include the new leading element.
6. WHEN a caller reads `ListBuffer.toList` twice with no intervening mutation THEN both calls SHALL return structurally equal lists with the same reference.
7. WHEN a caller reads `ListBuffer.toList` on an empty buffer THEN the buffer SHALL return `_Nil` without forcing a copy on the next `append`.
8. WHEN a caller reads `ListBuffer.unsafeTail` on an empty buffer THEN the buffer SHALL throw `NoSuchElementError`.

## R2. `ListBuffer.unprepend` cleanup and `insert` error bounds (findings 4, 7)

As a collection caller and maintainer, I want a drained `ListBuffer` to release its final node and `ListBuffer.insert` to report the valid maximum index.

1. WHEN `ListBuffer.unprepend` removes the final element (`length` becomes `0`) THEN the buffer SHALL clear its `last0` reference to `undefined` and reset its `exported` flag to `false`.
2. WHEN `ListBuffer.unprepend` leaves `length > 0` THEN the buffer SHALL leave `last0` and `exported` intact.
3. WHEN `ListBuffer.unprepend` is called on an empty buffer THEN it SHALL throw `NoSuchElementError`.
4. WHEN `ListBuffer.unprepend` empties a buffer and a caller later calls `append`, `prepend`, or `insert(0, elem)` THEN the buffer SHALL accept the new element and report the correct `length` and `toList`.
5. WHEN `ListBuffer.insert(idx, elem)` is called with `idx < 0` or `idx > length` THEN it SHALL throw `IndexOutOfBoundsError` with the message `${idx} is out of bounds (min 0, max ${length})`.
6. WHEN `ListBuffer.insert(idx, elem)` is called with `idx === length` on an empty or non-empty buffer THEN it SHALL append `elem` at the end.

## R3. `Queue.empty` returns a `Queue` (finding 2)

As a collection caller, I want `Queue.empty` to return a usable `Queue` instance instead of a plain `ArrayDeque`.

1. WHEN a caller calls `Queue.empty()` THEN it SHALL return an instance of `Queue` with `length === 0`, `isEmpty === true`, and working `enqueue`, `dequeue`, and `toArray` methods.
2. WHEN a caller calls `Queue.empty(initialSize)` with a valid non-negative `initialSize < 1 << 30` THEN it SHALL return an empty `Queue` initialized with the capacity returned by `alloc(initialSize)`.
3. WHEN a caller calls `enqueue` multiple times and then `dequeue` on a `Queue` THEN `dequeue` SHALL return elements in FIFO order.
4. WHEN a caller calls `dequeue` on an empty `Queue` THEN it SHALL throw `NoSuchElementError`.
5. IF `Queue.empty(initialSize)` receives `initialSize < 0` or `initialSize >= 1 << 30` THEN it SHALL throw the error from `alloc(initialSize)`.

## R4. Re-entrant `HashMap.updateWith` safety (finding 3)

As a collection caller, I want `HashMap.updateWith` to preserve accurate `size` and bucket placement even when its callback mutates the same map.

1. WHEN `updateWith(key, f)` runs and `f` does not mutate the map THEN it SHALL insert on `Nothing -> Just`, update on `Just -> Just`, delete on `Just -> Nothing`, do nothing on `Nothing -> Nothing`, and return the value returned by `f`.
2. IF `previousValue` is `Just`, `f` calls `clear()` or deletes `key`, and `f` returns `Nothing()` THEN `size` SHALL reflect only the actual removals (never negative) and `has(key)` SHALL be `false`.
3. IF `f` inserts enough keys to grow the table and returns `Just(value)` THEN `updateWith` SHALL store `value` in the bucket for the current table size so `get(key)` returns `Just(value)` and `size` is accurate.
4. IF `previousValue` is `Nothing`, `f` inserts `key` into the map, and `f` returns `Just(value)` THEN `updateWith` SHALL update that entry to `value` without adding a duplicate node and SHALL keep `size` accurate.
5. IF `previousValue` is `Nothing`, `f` inserts `key` into the map, and `f` returns `Nothing()` THEN `updateWith` SHALL leave the inserted entry in the map.
6. IF `f` throws an error THEN `updateWith` SHALL propagate that error without running a deferred insert, update, or delete.

## R5. Shared `TableIterator` and removal of unused exports (finding 5)

As a maintainer, I want one iterator implementation shared by `HashMap` and `HashSet` without duplicate classes.

1. `packages/base/src/collection/mutable/internal.ts` SHALL export `TableIterator<N extends { next: N | undefined }, A>` implementing `Iterator<A>`.
2. WHEN a caller iterates a `HashMap` or `HashSet` THEN `[Symbol.iterator]()` SHALL return a `TableIterator` instance that yields every live entry or key, returns `{ done: true, value: undefined }` when exhausted, and stays done after `return()` is called.
3. `packages/base/src/collection/mutable/HashMap.ts` SHALL NOT export `HashMapIterator`.
4. `packages/base/src/collection/mutable/HashSet.ts` SHALL NOT export `HashSetIterator`.

## R6. Capacity overflow guards in `alloc` and `tableSizeFor` (finding 6)

As a collection caller, I want huge capacity arguments to fail cleanly or clamp to the maximum supported power of two instead of wrapping in 32-bit math.

1. IF `alloc(len)` receives `len < 0` THEN it SHALL throw `Error("Non-negative array size required")`.
2. IF `alloc(len)` receives `len >= 1 << 30` (including `1 << 30`, `2 ** 31`, `2 ** 32`, and `Infinity`) THEN it SHALL throw `Error("ArrayDeque too big - cannot allocate ArrayDeque of length ${len}")`.
3. WHEN `alloc(len)` receives `0 <= len < 1 << 30` THEN it SHALL return a power of two at least `DEFAULT_INITIAL_SIZE` (`16`) and greater than `len` (up to `1 << 30` for `len = (1 << 30) - 1`).
4. WHEN `tableSizeFor(capacity)` receives `capacity >= 1 << 30` (including `1 << 30`, `(1 << 30) + 1`, `2 ** 31`, and `Infinity`) THEN it SHALL return `1 << 30`.
5. WHEN `tableSizeFor(capacity)` receives `capacity < 1 << 30` THEN it SHALL keep its existing power-of-two sizing (for example, `8` for `0` and `5`, `16` for `16`, and `32` for `17`).

## R7. Regression tests and validation

As a maintainer, I want deterministic regression tests covering R1 through R6 without allocating gigabyte arrays or relying on garbage collection timing.

1. WHEN the `@fncts/base` test suite runs THEN tests in `packages/base/test/collection/mutable/` SHALL cover R1 through R6.
2. Tests for `alloc` and `tableSizeFor` boundary inputs SHALL call those helpers directly instead of constructing a `HashMap` or `ArrayDeque` of length `1 << 30`.
3. Tests for `ListBuffer.unprepend` cleanup SHALL be deterministic and SHALL NOT depend on garbage collection timing or `WeakRef` collection deadlines.
4. `pnpm build` and `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run` SHALL pass.

## Non-Functional Requirements

- No new dependencies.
- `ListBuffer` copy-on-write on `exported` buffers SHALL use iteration instead of recursion so large buffers do not overflow the call stack.
- Unexported `ListBuffer` appends SHALL stay O(1).
- `TableIterator` SHALL preserve the existing single-pass bucket-and-chain traversal behavior and `return()` termination semantics.

## Exclusions

- Do not modify callers outside `packages/base/src/collection/mutable/`, such as `packages/io/src/internal/Scheduler.ts`.
- Do not delete `packages/base/src/collection/mutable/Queue.ts`.
- Do not keep compatibility wrappers or re-exports for `HashMapIterator` or `HashSetIterator`.
- Do not refactor `HashMap._set` to call `HashMap._setHash`, and do not deduplicate non-iterator code between `HashMap` and `HashSet`.
- Do not change `alloc` behavior for `NaN` or non-integer values beyond the `len >= 1 << 30` guard, and do not change `tableSizeFor` behavior for negative or zero capacities.
- Do not change `Queue`'s inherited `(array, start, end)` constructor signature.
- Do not add files to or remove files from `packages/base/src/collection/mutable/`, so `packages/base/src/collection/mutable.ts` requires no regeneration.
