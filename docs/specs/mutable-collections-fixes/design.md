# Design: Mutable collections review fixes

Status: Planned. This specification does not authorize implementation.

[Requirements](./requirements.md) · [Tasks](./tasks.md)

## Overview

This design fixes all seven findings in [mutable-collections.md](../../reviews/mutable-collections.md) and extends `ListBuffer` aliasing protection to `unsafeTail`. All source changes stay inside `packages/base/src/collection/mutable/`. No new files are added under `packages/base/src/collection/mutable/`, so the generated type barrel [mutable.ts](../../../packages/base/src/collection/mutable.ts) stays unchanged.

## Architecture and Component Changes

### 1. `packages/base/src/collection/mutable/internal.ts`

Source: [internal.ts](../../../packages/base/src/collection/mutable/internal.ts).

#### `tableSizeFor(capacity: number)`

Clamp `capacity` to `1 << 30` before multiplying by `2` and calling `highestOneBit`:

```ts
export function tableSizeFor(capacity: number) {
  return highestOneBit(Math.max(Math.min(capacity, 1 << 30) - 1, 4) * 2);
}
```

The argument to `highestOneBit` is at most `((1 << 30) - 1) * 2 = 2147483646`, which fits in a signed 32-bit integer (`<= 2147483647`). Therefore `highestOneBit` stays positive and returns at most `1 << 30`, so the outer `Math.min(..., 1 << 30)` is no longer needed.

Boundary values:
- `capacity = 0`: `Math.max(-1, 4) * 2 = 8` -> `8`.
- `capacity = 5`: `Math.max(4, 4) * 2 = 8` -> `8`.
- `capacity = 16`: `Math.max(15, 4) * 2 = 30` -> `16`.
- `capacity = 17`: `Math.max(16, 4) * 2 = 32` -> `32`.
- `capacity = 1 << 30`: `2147483646` -> `1 << 30`.
- `capacity = (1 << 30) + 1`, `2 ** 31`, `Infinity`: clamped to `1 << 30` -> `1 << 30`.

Maps to: R6.4, R6.5.

#### `TableIterator<N extends { next: N | undefined }, A>`

Extract the shared bucket-array and linked-list chain iterator from `HashMap.ts` and `HashSet.ts`:

```ts
export class TableIterator<N extends { next: N | undefined }, A> implements Iterator<A> {
  private node: N | undefined;
  private i    = 0;
  private len: number;
  private done = false;
  constructor(
    private table: Array<N | undefined>,
    private extract: (nd: N) => A,
  ) {
    this.len = table.length;
  }

  next(): IteratorResult<A> {
    if (this.done) {
      return this.return();
    }
    if (this.node === undefined) {
      while (this.i < this.len) {
        const n = this.table[this.i];
        this.i += 1;
        if (n != null) {
          this.node = n;
          break;
        }
      }
      if (this.node === undefined) {
        return this.return();
      }
    }
    const value = this.extract(this.node);
    this.node   = this.node.next;
    return { done: false, value };
  }

  return(value?: unknown): IteratorReturnResult<unknown> {
    if (!this.done) {
      this.done = true;
    }
    return { done: true, value };
  }
}
```

Maps to: R5.1, R5.2.

### 2. `packages/base/src/collection/mutable/HashMap.ts`

Source: [HashMap.ts](../../../packages/base/src/collection/mutable/HashMap.ts).

Changes:
- Import `TableIterator` from `@fncts/base/collection/mutable/internal`.
- Return `new TableIterator(this.table, (nd) => [nd.key, nd.value])` from `[Symbol.iterator]()`.
- Remove `export class HashMapIterator`.
- Rewrite `updateWith(key, f)` to compute `hash` once, look up `foundNode` via `Node.findNode`, invoke `f(previousValue)`, and apply the result with the existing `_setHash` and `_deleteHash` methods:

```ts
  updateWith(key: K, f: (v: Maybe<V>) => Maybe<V>): Maybe<V> {
    const hash          = this.computeHash(key);
    const n             = this.table[this.index(hash)];
    const foundNode     = n === undefined ? undefined : n.findNode(key, hash, this.config.equals);
    const previousValue = foundNode === undefined ? Nothing() : Just(foundNode.value);
    const nextValue     = f(previousValue);
    nextValue.match(
      () => {
        if (foundNode !== undefined) {
          this._deleteHash(key, hash);
        }
      },
      (value) => {
        this._setHash(key, value, hash, false);
      },
    );
    return nextValue;
  }
```

Behavioral notes:
- Calling `Node.findNode` walks to the end of a collision chain instead of stopping early on `nd.hash > hash`. This matches `HashMap.findNode`, which `get`, `has`, and `unsafeGet` already use.
- `_setHash` checks `this.contentSize + 1 >= this.threshold` before calling `_set0`. Previously `updateWith` checked `this.contentSize + 1 > this.threshold` only on inserts. Reusing `_setHash` aligns `updateWith` with `HashMap.set` and puts the previously unused `_setHash` method to work. Note that an update of an existing key when `contentSize + 1 === threshold` can trigger `growTable`, matching `HashMap.set`.
- If `f` calls `clear()` or deletes `key` and returns `Nothing()`, `_deleteHash(key, hash)` searches the current table, finds nothing, and leaves `contentSize` untouched (no `-1`).
- If `f` inserts enough keys to grow the table and returns `Just(value)`, `_setHash` computes `this.index(hash)` against the current table length.
- If `previousValue` is `Nothing` and `f` inserts `key`, returning `Just(value)` updates the inserted node in place without duplication, and returning `Nothing()` leaves the inserted entry in the map.
- If `f` throws, neither `_setHash` nor `_deleteHash` runs.

Compatibility note: Removing `HashMapIterator` breaks external consumers that import `HashMapIterator` directly from `@fncts/base/collection/mutable/HashMap`. No file in this repository imports it.

Maps to: R4.1–R4.6, R5.2, R5.3.

### 3. `packages/base/src/collection/mutable/HashSet.ts`

Source: [HashSet.ts](../../../packages/base/src/collection/mutable/HashSet.ts).

Changes:
- Import `TableIterator` from `@fncts/base/collection/mutable/internal`.
- Return `new TableIterator(this.table, (nd) => nd.key)` from `[Symbol.iterator]()`.
- Remove `export class HashSetIterator`.

Compatibility note: Removing `HashSetIterator` breaks external consumers that import `HashSetIterator` directly from `@fncts/base/collection/mutable/HashSet`. No file in this repository imports it.

Maps to: R5.2, R5.4.

### 4. `packages/base/src/collection/mutable/ArrayDeque.ts`

Source: [ArrayDeque.ts](../../../packages/base/src/collection/mutable/ArrayDeque.ts).

Changes:
- Export `DEFAULT_INITIAL_SIZE` and `alloc` so `Queue.ts` can reuse them directly.
- Add `if (len >= 1 << 30)` before shifting in `alloc(len)` and remove the dead `if (size < 0)` check:

```ts
export const DEFAULT_INITIAL_SIZE = 16;

export function alloc(len: number): number {
  if (len < 0) throw new Error("Non-negative array size required");
  if (len >= 1 << 30) throw new Error(`ArrayDeque too big - cannot allocate ArrayDeque of length ${len}`);
  const size = ((1 << 31) >>> Math.clz32(len)) << 1;
  return Math.max(size, DEFAULT_INITIAL_SIZE);
}
```

Boundary check:
- `len = -1`: throws `"Non-negative array size required"`.
- `len = 0`: `Math.clz32(0) = 32`, `size = 0`, returns `16`.
- `len = 1`: `Math.clz32(1) = 31`, `size = 2`, returns `16`.
- `len = 16`: `Math.clz32(16) = 27`, `size = 32`, returns `32`.
- `len = (1 << 30) - 1`: `Math.clz32(1073741823) = 2`, `size = 1 << 30`, returns `1 << 30`.
- `len = 1 << 30`, `2 ** 31`, `2 ** 32`, `Infinity`: throws `"ArrayDeque too big - cannot allocate ArrayDeque of length ${len}"`.

Maps to: R3.2, R3.5, R6.1–R6.3.

### 5. `packages/base/src/collection/mutable/Queue.ts`

Source: [Queue.ts](../../../packages/base/src/collection/mutable/Queue.ts).

Changes:
- Import `alloc` and `DEFAULT_INITIAL_SIZE` from `@fncts/base/collection/mutable/ArrayDeque`.
- Override `static empty`:

```ts
import { alloc, ArrayDeque, DEFAULT_INITIAL_SIZE } from "@fncts/base/collection/mutable/ArrayDeque";

/**
 * @@ type fncts.MutableQueue
 * @@ companion fncts.MutableQueue
 */
export class Queue<A> extends ArrayDeque<A> {
  static empty<A>(initialSize = DEFAULT_INITIAL_SIZE): Queue<A> {
    return new Queue(new Array(alloc(initialSize)), 0, 0);
  }
  enqueue(elem: A): this {
    return this.addOne(elem);
  }
  dequeue(): A {
    return this.removeHead();
  }
}
```

Compatibility note: `Queue<A>` is a subtype of `ArrayDeque<A>`, so overriding `static empty` with return type `Queue<A>` is type-safe and fixes the inherited bug. The inherited constructor `(array, start, end)` stays unchanged.

Maps to: R3.1–R3.5.

### 6. `packages/base/src/collection/mutable/ListBuffer.ts`

Source: [ListBuffer.ts](../../../packages/base/src/collection/mutable/ListBuffer.ts).

Changes:
- Add `private exported = false`.
- In `unsafeTail`: when `this.len > 1`, set `this.exported = true`. Do not overwrite `this.exported` with `false` when `this.len === 1`, because an earlier `toList` call may have already exported the head node.
- In `toList`: set `this.exported = !this.isEmpty` and return `this.first`.
- In `append`: when `this.len > 0`, call `this.ensureUnaliased()` before setting `this.last0!.tail = last1`.
- In `unprepend`: after decrementing `this.len`, if `this.len === 0`, set `this.last0 = undefined` and `this.exported = false`. Leave `this.exported` unchanged when `this.len > 0`, because `this.first` still points into any exported list.
- In `insert`:
  - Fix the error message from `max ${this.len - 1}` to `max ${this.len}`.
  - When `idx === this.len`, call `this.append(elem)`.
  - When `idx > 0 && idx < this.len`, call `this.ensureUnaliased()` before calling `this.locate(idx)`, so `p` points into the unaliased chain rather than the previously exported chain.
  - When `idx === 0 && idx < this.len`, do not copy, because assigning `this.first = new Cons(elem, this.first)` does not mutate any existing `.tail`.
- Add `private ensureUnaliased()` and iterative `private copy()`:

```ts
  private ensureUnaliased(): void {
    if (this.exported) {
      this.copy();
    }
  }

  private copy(): void {
    const first1 = new Cons((this.first as Cons<A>).head, _Nil);
    let last1    = first1;
    let cur      = (this.first as Cons<A>).tail;
    while (cur._tag === "Cons") {
      const next = new Cons(cur.head, _Nil);
      last1.tail = next;
      last1      = next;
      cur        = cur.tail;
    }
    this.first    = first1;
    this.last0    = last1;
    this.exported = false;
  }
```

Maps to: R1.1–R1.8, R2.1–R2.6.

## Key Decisions

### Decision: Keep `Queue.ts` and override `static empty`

Context: `packages/base/src/collection/mutable/Queue.ts` has no callers in this repository and inherits `ArrayDeque.empty()`.
Options considered:
1. Delete `Queue.ts` and regenerate `mutable.ts`.
2. Keep `Queue.ts`, override `static empty`, and add unit tests.
Decision: Option 2.
Rationale: The user selected keeping `Queue.ts` and fixing `static empty` with tests.

### Decision: Remove `HashMapIterator` and `HashSetIterator` exports

Context: `HashMapIterator` and `HashSetIterator` are identical 42-line classes with no callers in this repository. `HashMapIterator` has 3 type parameters, `HashSetIterator` has 2 type parameters, and `TableIterator` has 2 type parameters.
Options considered:
1. Move `TableIterator` to `internal.ts` and remove both old exports.
2. Keep wrappers preserving the old names and generic arities.
3. Re-export `TableIterator` directly under both old names (changing `HashMapIterator` arity).
Decision: Option 1.
Rationale: The user selected removing the unused exports to avoid redundant wrappers and mismatched generic arity.

### Decision: Mark `exported = true` in `ListBuffer.unsafeTail` when `len > 1`

Context: `ListBuffer.unsafeTail` returns `(this.first as Cons<A>).tail` directly, which exposes internal mutable `Cons` nodes when the buffer has more than one element.
Options considered:
1. Mark `exported = true` in `unsafeTail` when `len > 1`.
2. Keep aliasing protection only in `toList`.
Decision: Option 1.
Rationale: The user selected protecting `unsafeTail` as well. Guarding on `if (this.len > 1)` avoids copying when the returned tail is `_Nil` and avoids clearing an existing `exported = true` flag set by `toList`.

## Error Handling

| Function | Error condition | Behavior |
|---|---|---|
| `ListBuffer.unsafeTail` | Empty buffer | Throws `NoSuchElementError("tail on empty ListBuffer")` |
| `ListBuffer.unprepend` | Empty buffer | Throws `NoSuchElementError("unprepend on empty ListBuffer")` |
| `ListBuffer.insert` | `idx < 0 \|\| idx > this.len` | Throws `IndexOutOfBoundsError("${idx} is out of bounds (min 0, max ${this.len})")` |
| `Queue.dequeue` | Empty queue | Throws `NoSuchElementError("empty collection")` (inherited from `ArrayDeque.removeHead`) |
| `alloc` / `Queue.empty` | `len < 0` | Throws `Error("Non-negative array size required")` |
| `alloc` / `Queue.empty` | `len >= 1 << 30` | Throws `Error("ArrayDeque too big - cannot allocate ArrayDeque of length ${len}")` |
| `HashMap.updateWith` | Callback `f` throws | Propagates error with no deferred map write |

## Testing Strategy

All tests live in `packages/base/test/collection/mutable/` and follow `@fncts/base` conventions (`suite`, `test`, `.assert()`, no Vitest `expect()`):

- `listBuffer.test.ts` (modify):
  - `toList` followed by `append` leaves snapshot unchanged.
  - `toList` followed by `insert` in middle leaves snapshot unchanged.
  - `toList` followed by `prepend` and `insert(0, x)` leaves snapshot unchanged and updates buffer.
  - `unsafeTail` on `length > 1` followed by `append` leaves returned tail unchanged; `unsafeTail` on `length >= 3` (for example `[1, 2, 3]`) followed by `insert` at `idx >= 2` (for example `insert(2, 99)`) leaves returned tail unchanged so the test would fail if `unsafeTail` forgot to set `exported = true`.
  - `toList` then `unsafeTail` on `length === 1` then `append` leaves the `toList` snapshot unchanged.
  - `toList` on `length > 1` then `unprepend` then `append` leaves snapshot unchanged.
  - `toList` on empty buffer then `append` leaves `Nil()` snapshot intact and keeps `exported === false` (checked both immediately after `toList` and after the first `append`).
  - Repeated `toList` calls with no intervening mutation return the exact same object reference (`const first = b.toList; const second = b.toList; (first === second).assert(isTrue)`), because the existing `strictEqualTo` test checks `Equatable.strictEquals` rather than reference identity.
  - `unprepend` single element clears `last0` and resets `exported` to `false` (asserted deterministically via runtime property inspection `(b as unknown as { last0: unknown; exported: boolean })` to avoid flaky GC tests), and subsequent `append`, `prepend`, and `insert(0, x)` work properly.
  - `unprepend` leaving `length > 0` keeps `exported` true and `last0` defined.
  - `insert` out-of-bounds error message reports `max 0` on empty buffer and `max 2` on buffer of length 2.
- `queue.test.ts` (new):
  - `Queue.empty()` returns `instanceof Queue`, `length === 0`, `isEmpty === true`.
  - `Queue.empty(32)` returns an empty `Queue` with backing capacity `alloc(32)` (`64`), checked via `(q as unknown as { array: unknown[] }).array.length === 64`.
  - `enqueue` and `dequeue` preserve FIFO order and update `length` and `toArray()`.
  - `dequeue` on empty `Queue` throws `NoSuchElementError`.
  - `Queue.empty(-1)` throws `Error` with exact message `"Non-negative array size required"`, and `Queue.empty(1 << 30)` throws `Error` with exact message `` `ArrayDeque too big - cannot allocate ArrayDeque of length ${1 << 30}` ``.
- `hashMap.test.ts` (modify):
  - `updateWith` callback clears map and returns `Nothing()` (`size === 0`, `has(key) === false`).
  - `updateWith` callback deletes `key` and returns `Nothing()` (`size === 0`, `has(key) === false`).
  - `updateWith` callback inserts enough keys to trigger table growth and changes the target key's bucket index (using identity hashing `HashEq({ hash: (n: number) => n, equals: (a, b) => a === b })`, call `updateWith` on missing key `16`, insert keys `0`–`11` inside the callback to grow `table.length` from `16` to `32` while raising `threshold` from `12` to `24`, and return `Just(v)`; assert `get(16)` returns `Just(v)` and `size === 13`). Without re-indexing, key `16` lands in bucket `0` instead of bucket `16`.
  - `updateWith` callback inserts `key` when `previousValue` is `Nothing` and returns `Just(v)` (`get(key)` returns `Just(v)`, `size` counts `key` once).
  - `updateWith` callback inserts `key` when `previousValue` is `Nothing` and returns `Nothing()` (inserted entry remains).
  - `updateWith` callback throws (error propagates, map keeps only mutations performed before the throw).
  - Iteration tests assert `(iterator instanceof TableIterator).assert(isTrue)`, make sure that early `return()` keeps the iterator done on later `next()` calls, and assert an exhausted iterator returns `{ done: true, value: undefined }`.
- `hashSet.test.ts` (modify):
  - Iteration tests assert `(iterator instanceof TableIterator).assert(isTrue)`, make sure that early `return()` keeps the iterator done on later `next()` calls, and assert an exhausted iterator returns `{ done: true, value: undefined }`.
- `arrayDeque.test.ts` (modify):
  - Direct tests for `alloc(-1)` (throws exact message `"Non-negative array size required"`), `alloc(0)` (`16`), `alloc(1)` (`16`), `alloc(16)` (`32`), `alloc((1 << 30) - 1)` (`1 << 30`), and `alloc(len)` for `1 << 30`, `2 ** 31`, `2 ** 32`, and `Infinity` (each throws exact message `` `ArrayDeque too big - cannot allocate ArrayDeque of length ${len}` ``).
- `internal.test.ts` (new):
  - Direct tests for `tableSizeFor(0)` (`8`), `tableSizeFor(5)` (`8`), `tableSizeFor(16)` (`16`), `tableSizeFor(17)` (`32`), `tableSizeFor(1 << 30)` (`1 << 30`), `tableSizeFor((1 << 30) + 1)` (`1 << 30`), `tableSizeFor(2 ** 31)` (`1 << 30`), and `tableSizeFor(Infinity)` (`1 << 30`).
  - Direct tests for `TableIterator` over empty tables, sparse buckets, collision chains, exhaustion, and `return()`.

Validation commands from repository root:
1. `pnpm build`
2. `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`

Note: `packages/base/vitest.config.ts` includes `build/test/**/*.test.js`, so both new test files are discovered automatically after `pnpm build-pack` (or test TypeScript compilation in `pnpm --filter @fncts/base test run`).
