# Tasks: Mutable collections review fixes

Status: Planned. Do not start implementation until explicitly requested.

[Requirements](./requirements.md) · [Design](./design.md)

Keep all tasks unchecked because implementation has not started. All tests in `packages/base/test/collection/mutable/` use `suite`, `test`, and `.assert()` (never Vitest's `expect()`), with ambient imports `@fncts/base/global` and `@fncts/io/global` where extension methods are needed.

- [x] 1. Update shared hash table helpers and iterator in `internal.ts`
  - Modify `packages/base/src/collection/mutable/internal.ts`.
  - Rewrite `tableSizeFor(capacity)` to clamp `capacity` to `1 << 30` before multiplying by `2` and calling `highestOneBit`.
  - Add `export class TableIterator<N extends { next: N | undefined }, A> implements Iterator<A>`.
  - Add `packages/base/test/collection/mutable/internal.test.ts` testing `tableSizeFor` at `0`, `5`, `16`, `17`, `1 << 30`, `(1 << 30) + 1`, `2 ** 31`, and `Infinity`, and testing `TableIterator` on empty tables, sparse buckets, collision chains, exhaustion, and `return()`.
  - _Requirements: R5.1, R6.4, R6.5, R7.1, R7.2_

- [x] 2. Fix `HashMap.updateWith` and switch `HashMap` to `TableIterator`
  - Modify `packages/base/src/collection/mutable/HashMap.ts`.
  - Import `TableIterator` from `@fncts/base/collection/mutable/internal`, instantiate it in `[Symbol.iterator]()`, and remove `export class HashMapIterator`.
  - Rewrite `updateWith(key, f)` to compute `hash` once, look up `foundNode` with `Node.findNode`, invoke `f(previousValue)`, then call `this._setHash(key, value, hash, false)` on `Just` or `this._deleteHash(key, hash)` when `previousValue` was `Just` and `nextValue` is `Nothing`.
  - Update `packages/base/test/collection/mutable/hashMap.test.ts` with re-entrant `updateWith` tests (clear + `Nothing`, delete + `Nothing`, table growth on a missing key whose bucket changes — e.g. identity hashing, missing key `16`, insert `0`–`11` inside callback to grow 16 -> 32 buckets, return `Just(v)`, assert `get(16)` and `size === 13` — insert on `Nothing` + `Just`, insert on `Nothing` + `Nothing`, callback throwing) and iterator tests asserting `instanceof TableIterator`, early `return()`, and exhausted `{ done: true, value: undefined }`.
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R4.6, R5.2, R5.3, R7.1_
  - _Depends on: Task 1_

- [x] 3. Switch `HashSet` to `TableIterator`
  - Modify `packages/base/src/collection/mutable/HashSet.ts`.
  - Import `TableIterator` from `@fncts/base/collection/mutable/internal`, instantiate it in `[Symbol.iterator]()`, and remove `export class HashSetIterator`.
  - Update `packages/base/test/collection/mutable/hashSet.test.ts` with iterator tests asserting `instanceof TableIterator`, early `return()`, and exhausted `{ done: true, value: undefined }`.
  - _Requirements: R5.2, R5.4, R7.1_
  - _Depends on: Task 1_

- [x] 4. Guard `ArrayDeque.alloc` and override `Queue.empty`
  - Modify `packages/base/src/collection/mutable/ArrayDeque.ts` to export `DEFAULT_INITIAL_SIZE` and `alloc`, add `if (len >= 1 << 30)` throwing `Error(\`ArrayDeque too big - cannot allocate ArrayDeque of length ${len}\`)` before shifting, and remove the dead `if (size < 0)` branch.
  - Modify `packages/base/src/collection/mutable/Queue.ts` to import `alloc` and `DEFAULT_INITIAL_SIZE` from `@fncts/base/collection/mutable/ArrayDeque` and add `static empty<A>(initialSize = DEFAULT_INITIAL_SIZE): Queue<A>`.
  - Update `packages/base/test/collection/mutable/arrayDeque.test.ts` with direct `alloc` tests for `-1` (asserting exact message `"Non-negative array size required"`), `0`, `1`, `16`, `(1 << 30) - 1`, and `1 << 30`, `2 ** 31`, `2 ** 32`, `Infinity` (each asserting exact message `` `ArrayDeque too big - cannot allocate ArrayDeque of length ${len}` ``).
  - Add `packages/base/test/collection/mutable/queue.test.ts` testing `Queue.empty()` returns `instanceof Queue`, custom `initialSize` (`Queue.empty(32)` has backing array length `64`), FIFO `enqueue`/`dequeue` order, `length`/`isEmpty`/`toArray()`, `dequeue` on empty throwing `NoSuchElementError`, and invalid `initialSize` (`-1` throwing `"Non-negative array size required"`, `1 << 30` throwing `` `ArrayDeque too big - cannot allocate ArrayDeque of length ${1 << 30}` ``).
  - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5, R6.1, R6.2, R6.3, R7.1, R7.2_

- [x] 5. Fix `ListBuffer` aliasing, `unprepend` cleanup, and `insert` bounds message
  - Modify `packages/base/src/collection/mutable/ListBuffer.ts`.
  - Add `private exported = false`, `private ensureUnaliased()`, and iterative `private copy()`.
  - Set `this.exported = !this.isEmpty` in `toList`, and set `if (this.len > 1) { this.exported = true; }` in `unsafeTail`.
  - Call `this.ensureUnaliased()` in `append` when `this.len > 0` and in `insert` when `idx > 0 && idx < this.len` before `this.locate(idx)`.
  - In `unprepend`, when `this.len === 0`, set `this.last0 = undefined` and `this.exported = false`.
  - In `insert`, change the out-of-bounds error message from `max ${this.len - 1}` to `max ${this.len}`.
  - Update `packages/base/test/collection/mutable/listBuffer.test.ts` with tests for `append`/`insert` after `toList`, `append` after `unsafeTail` on `length > 1`, `insert` at `idx >= 2` after `unsafeTail` on `length >= 3` (e.g. `[1, 2, 3]` with `insert(2, 99)`), `toList` then `unsafeTail` on `length === 1` then `append`, `toList` on `length > 1` then `unprepend` then `append`, `prepend`/`insert(0, x)` after `toList`, `toList` on empty buffer then `append` (asserting `exported === false` after `toList` and after the first `append`), repeated `toList` reference identity (`(first === second).assert(isTrue)` rather than relying on `strictEqualTo`), `unprepend` to empty clearing `last0` and resetting `exported` (checked deterministically without GC timing) and allowing reuse, `unprepend` leaving `length > 0` keeping `exported` true and `last0` defined, and `insert` out-of-bounds messages on empty (`max 0`) and length-2 (`max 2`) buffers.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R1.8, R2.1, R2.2, R2.3, R2.4, R2.5, R2.6, R7.1, R7.3_

- [x] 6. Validate build and tests
  - Confirm no files were added or removed under `packages/base/src/collection/mutable/` and `packages/base/src/collection/mutable.ts` needs no changes.
  - From the repository root run `pnpm build`.
  - From the repository root run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`.
  - Confirm both new test files (`internal.test.ts`, `queue.test.ts`) and all modified mutable collection test files compile, are discovered by Vitest, and pass.
  - _Requirements: R7.1, R7.2, R7.3, R7.4_
  - _Depends on: Tasks 1, 2, 3, 4, 5_
