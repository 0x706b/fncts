# Review: `packages/base/src/collection/mutable`

What this change does:
`packages/base/src/collection/mutable` implements five mutable data structures (`ArrayDeque`, `Queue`, `ListBuffer`, `HashMap`, `HashSet`) and shared hash/array helpers in `packages/base/src/collection/mutable/internal.ts`. They back core library internals such as `@fncts/io` schedulers, hubs, subjects, and `@fncts/cache` in long-lived Node.js/JS processes (assumed load: single-threaded JS runtime with long-lived services and potentially large collections).

## Must fix

1. **`ListBuffer.toList` returns a list that later writes silently mutate** (`packages/base/src/collection/mutable/ListBuffer.ts:L48-L96`)
   - **What this is:** `ListBuffer` builds an immutable `List` (a singly linked list of `Cons` nodes) and exposes it via `toList`.
   - **Problem:** `toList` returns `this.first` directly, and `append` / `insert` mutate `.tail` on existing `Cons` nodes in place. If a caller reads `const snap = buf.toList` and then calls `buf.append(2)` or `buf.insert(1, 99)`, `snap` changes underneath them even though `List` is supposed to be immutable.
   - **Fix:** Add an `exported` boolean flag (like Scala's `ListBuffer`, which this file is ported from): set `this.exported = !this.isEmpty` in `toList`, and clone the `Cons` chain before mutating `.tail` in `append` or `insert` when `this.exported` is true. Add a test for mutating after `toList`.
   - **If we skip it:** Any caller that reuses a `ListBuffer` after reading `toList` corrupts previously returned immutable `List` values, breaking equality and map/set keys that hold those lists.

2. **`Queue.empty()` returns an `ArrayDeque` instead of a `Queue`** (`packages/base/src/collection/mutable/Queue.ts:L7-L14`, `packages/base/src/collection/mutable/ArrayDeque.ts:L22-L24`)
   - **What this is:** `Queue` subclasses `ArrayDeque` to add `enqueue` and `dequeue`.
   - **Problem:** `Queue` inherits `ArrayDeque.empty()`, which hardcodes `new ArrayDeque(...)`. Calling `Queue.empty()` returns an `ArrayDeque` with no `enqueue` or `dequeue` methods, and `Queue` has no zero-argument constructor or tests (and no callers in this repo).
   - **Fix:** Either delete `packages/base/src/collection/mutable/Queue.ts` since nothing in the repo uses it, or override `static empty<A>(initialSize = DEFAULT_INITIAL_SIZE): Queue<A>` to construct `new Queue(...)` and add a test.
   - **If we skip it:** Anyone importing `Queue` and calling `Queue.empty()` hits a compile error or a runtime `TypeError`.

3. **`HashMap.updateWith` corrupts size or bucket placement if its callback mutates the map** (`packages/base/src/collection/mutable/HashMap.ts:L79-L128`)
   - **What this is:** `updateWith(key, f)` looks up `key`, calls user function `f` with the current value, and inserts, updates, or deletes based on the return value.
   - **Problem:** It caches `indexedHash`, `previousNode`, and `foundNode` before calling `f`. If `f` calls `map.clear()` and returns `Nothing()`, `updateWith` still runs `this.contentSize -= 1` (leaving `size === -1`); if `f` inserts enough keys to grow the table and returns `Just(v)`, `updateWith` writes into the stale `indexedHash` bucket from the old table size so `map.get(key)` can never find it.
   - **Fix:** After `f(previousValue)` returns, call the existing `this._setHash(key, nextValue.value, hash, false)` when `nextValue` is `Just` and `this._deleteHash(key, hash)` when `previousValue` was `Just` and `nextValue` is `Nothing`. This also removes ~35 lines of duplicated bucket logic and puts the currently unused `_setHash` method to work.
   - **If we skip it:** Re-entrant callbacks (a callback that touches the same map) silently corrupt `size` or lose keys.

## Should fix

4. **`ListBuffer.unprepend` leaks the last removed element when emptying the buffer** (`packages/base/src/collection/mutable/ListBuffer.ts:L65-L73`)
   - **What this is:** `unprepend()` pops and returns the first element of the buffer.
   - **Problem:** When the last element is popped (`this.len` becomes `0`), `this.last0` still holds a reference to the removed `Cons` node. In `packages/io/src/internal/Scheduler.ts:L42-L57`, `StagedScheduler.flush()` drains its `ListBuffer` with `unprepend()` and never appends again, pinning the last task closure in memory for the life of the scheduler.
   - **Fix:** Add `if (this.len === 0) { this.last0 = undefined; }` in `unprepend()`.
   - **If we skip it:** Every drained `ListBuffer` retains its final element and anything that element closes over until the buffer itself is garbage-collected.

5. **`HashMapIterator` and `HashSetIterator` are identical copies** (`packages/base/src/collection/mutable/HashMap.ts:L310-L352`, `packages/base/src/collection/mutable/HashSet.ts:L217-L258`)
   - **What this is:** Both classes walk a hash table's bucket array and linked-list chains to implement JS `Iterator`.
   - **Problem:** The two 42-line classes are line-for-line duplicates; any iterator fix has to be applied twice.
   - **Fix:** Move one generic `TableIterator<N extends { next: N | undefined }, A>` into `packages/base/src/collection/mutable/internal.ts` and use it from both `HashMap` and `HashSet` (re-exporting aliases if the class names are public).
   - **If we skip it:** Duplicate code stays in sync only by hand.

## Nice to have

6. **Huge capacity values bypass size guards in `alloc` and `tableSizeFor`** (`packages/base/src/collection/mutable/ArrayDeque.ts:L4-L9`, `packages/base/src/collection/mutable/internal.ts:L1-L3`)
   - **What this is:** Both helpers round a requested capacity up to a power of two and guard against 32-bit integer overflow (wrapping past 2³¹).
   - **Problem:** In `ArrayDeque`'s `alloc(len)`, `len = 2 ** 31` shifts to `0`, bypassing `size < 0` and returning `16` instead of throwing. In `tableSizeFor(capacity)`, `capacity = (1 << 30) + 1` makes `highestOneBit` return `-2147483648`, so `Math.min(..., 1 << 30)` returns a negative array length and crashes `new Array(...)` instead of capping at `1 << 30`.
   - **Fix:** Guard `if (len >= 1 << 30) throw ...` before shifting in `alloc`, and clamp `capacity` to `1 << 30` before `highestOneBit` in `tableSizeFor`.
   - **If we skip it:** Only affects callers passing bogus capacities over 1 billion.

7. **Off-by-one max bound in `ListBuffer.insert` error message** (`packages/base/src/collection/mutable/ListBuffer.ts:L80-L82`)
   - **What this is:** Bounds check for `insert(idx, elem)`, where `idx === this.len` is valid (appends to the end).
   - **Problem:** The error prints `max ${this.len - 1}` instead of `max ${this.len}` (on an empty buffer, it says `min 0, max -1`).
   - **Fix:** Change `${this.len - 1}` to `${this.len}`.
   - **If we skip it:** Minorly misleading error message when debugging out-of-bounds inserts.

---

Verdict: fix 1, 2, and 3 first.
Lean: -73 lines possible (plus 14 more if unused `Queue.ts` is deleted).
Not checked: did not execute the test suite to verify current pass/fail status.
