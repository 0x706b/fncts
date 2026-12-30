# Requirements: Port hamt_plus tests to HashMap

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).

## Goal and scope

Port the missing test scenarios from all 13 test files in `https://github.com/mattbierner/hamt_plus/tree/master/tests` into [hashMap.test.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/test/collection/immutable/hashMap.test.ts), and update immutable `HashMap` to match `hamt_plus` on same-value `set` identity and nested `beginMutation` / `endMutation` scopes.

This spec covers:

- `packages/base/src/collection/immutable/HashMap/internal.ts` (`mapLeafOps.updateLeaf`).
- `packages/base/src/collection/immutable/HashMap/definition.ts` (`HashMap` mutation depth field and `editable` getter).
- `packages/base/src/collection/immutable/HashMap/api.ts` (`makeWith`, `beginMutation`, `endMutation`, `setTree`).
- `packages/base/test/collection/immutable/hashMap.test.ts` (gap-fill scenarios from `hamt_plus`).

Out of scope:

- Changing `HashSet` or mutable `HashMap`.
- Adding new public methods to `HashMap` (such as `count`, `entries`, `setHash`, `removeHash`, or `tryGet`).
- Changing `HashMap.modify` insert callback arguments. In `fncts`, `modify` passes `Nothing()` on insert rather than zero arguments, and [hashMap.test.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/test/collection/immutable/hashMap.test.ts) already tests that contract.
- Duplicating scenarios that [hashMap.test.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/test/collection/immutable/hashMap.test.ts) already covers, or duplicating `hamt_plus` dual-style calls (`hamt.fn(h)` vs `h.fn()`).

## Terms and users

- A library consumer uses immutable `HashMap` (`@fncts/base/collection/immutable/HashMap`) and relies on persistent identity and composable transient mutations.
- A package maintainer maintains `HashMap`, its shared trie internals, and its Vitest/`@fncts/test` test suite.

## R1. Same-value leaf update identity

As a library consumer, I want setting or modifying an existing key with the same value to be a no-op so that persistent maps avoid unnecessary allocations and preserve reference identity.

### Acceptance criteria

1. WHEN `set` or `modify` / `modifyHash` updates an existing standalone leaf AND the callback returns `Just(v)` with `v === leaf.value.value`, THEN `HashMap` SHALL return the existing `LeafNode` unchanged (preserving its representative key) and SHALL return the original immutable `HashMap` instance (`next === base`).
2. WHEN `set` or `modify` / `modifyHash` updates an existing leaf inside a `CollisionNode` AND the callback returns `Just(v)` with `v === leaf.value.value`, THEN `HashMap` SHALL return the existing `LeafNode` and `CollisionNode` unchanged and SHALL return the original immutable `HashMap` instance (`next === base`).
3. WHEN `modify` / `modifyHash` returns the same `Maybe` reference (`v === leaf.value`), THEN `HashMap` SHALL continue to return the existing `LeafNode` and original immutable `HashMap` instance.
4. WHEN `set` or `modify` / `modifyHash` updates an existing unowned leaf AND the callback returns a different `Maybe` wrapper (`next !== leaf.value`) that is `Just(v)` with a value not strictly equal to the stored value (`v !== leaf.value.value`), THEN `HashMap` SHALL continue to replace the leaf with the supplied key and new value while leaving the earlier persistent map unchanged. Returning the original `Maybe` wrapper (`v => v`) for a stored `NaN` falls under R1.3 (preserved), whereas returning a fresh `Just(NaN)` (such as via `set(key, NaN)` or `modify(key, () => Just(NaN))`) falls under this criterion (replaced).

## R2. Nested transient mutation

As a library consumer, I want nested `beginMutation` / `endMutation` scopes so that helper functions can compose transient batches without prematurely freezing an outer transient map.

### Acceptance criteria

1. WHEN `beginMutation` is called on a `HashMap`, THEN the returned `HashMap` SHALL increment its mutation depth counter (`_editable + 1`) and its edit token (`edit + 1`).
2. WHEN `endMutation` is called on a `HashMap` with mutation depth greater than `0`, THEN `HashMap` SHALL decrement its mutation depth counter by `1` and return `this`.
3. WHEN `endMutation` is called on a `HashMap` with mutation depth `0`, THEN its mutation depth counter SHALL remain `0`.
4. WHEN `beginMutation` is called `N` times (`N >= 1`), THEN the `HashMap` SHALL remain editable (`map.editable === true`) and mutate in place until `endMutation` has been called `N` times, after which `map.editable` SHALL be `false` and subsequent updates SHALL not mutate the map in place.
5. WHEN a caller reads `map.editable`, THEN it SHALL continue to return a `boolean` (`true` when mutation depth `> 0`, `false` when `0`).

## R3. Ported `hamt_plus` test coverage (gap-fill)

As a package maintainer, I want `hashMap.test.ts` to cover all behavioral, boundary, and stress scenarios from `mattbierner/hamt_plus` that are not yet tested so that trie regressions are caught automatically.

### Acceptance criteria

1. WHEN running `size` tests (gaps from `count.js`), THEN the suite SHALL assert `size` at every step of a 57-key unordered insert and shuffled remove sequence, and at every step of a 57-key explicit-hash (`0..56`) array-node insert and remove sequence.
2. WHEN running iteration tests (gaps from `entries.js`), THEN the suite SHALL test empty iterator `.next().done` and `for..of`, single-entry `.next()` and `Array.from`, 3-entry `.next()` and `Array.from` (order-independent), 3-entry hash-0 collision `.next()` and `Array.from`, and a 20,000-entry value sum via `for..of`.
3. WHEN running `foldLeft` tests (gap from `fold.js`), THEN the suite SHALL test a 20,000-entry value sum via `foldLeft`.
4. WHEN running `forEach` tests (gaps from `forEach.js`), THEN the suite SHALL test no-op behavior on an empty map and a 20,000-entry value sum via `forEach`.
5. WHEN running `has` tests (gaps from `has.js`), THEN the suite SHALL test `false` on an empty map, `true` for stored values `3`, `false`, `null`, and `undefined`, and alternating char codes `'A'..'z'` for presence and absence.
6. WHEN running `isEmpty` tests (gaps from `isEmpty.js`), THEN the suite SHALL test 2-entry removal down to empty, 2-entry hash-0 collision removal down to empty, and a 57-key insert and shuffled remove sequence tracking `isEmpty` at every step.
7. WHEN running `keys` tests (gaps from `keys.js`), THEN the suite SHALL test an empty map, a single-entry map, a hash-0 collision, and a 57-key insert sequence (order-independent).
8. WHEN running `modify` / `modifyHash` tests (gaps from `modify.js`), THEN the suite SHALL test updating a single entry while preserving the original, inserting into an empty map, inserting an absent key into a 2-entry map while preserving the original, modifying colliding keys plus inserting a third colliding key via `modifyHash`, updating standalone and colliding leaves with an equal-but-distinct key and a fresh `Just` containing the strictly equal stored value via both `modify` and `modifyHash` (asserting unchanged map reference, unchanged leaf reference, and preserved representative key), and `NaN` updates contrasting `modify(key, (v) => v)` (preserves leaf and map identity) against a fresh `Just(NaN)` via `set` or `modify` (replaces leaf).
9. WHEN running `mutate` / `beginMutation` / `endMutation` tests (gaps from `mutation.js`), THEN the suite SHALL test multi-element insert into an empty map, nested `beginMutation.beginMutation` stepping through depths `0 -> 1 -> 2 -> 1 -> 0 -> 0` (including an extra `endMutation` at depth `0`) followed by another `beginMutation` asserting `editable === true` and that in-place updates work, no mutation leak before a `mutate` scope, no mutation leak after a `mutate` scope, independent chained `mutate` calls (`h -> h1 -> h2`), a 30-word batch insert followed by a second 30-word batch insert (`x + x`), and a 30-word batch insert followed by full removal inside one `mutate`.
10. WHEN running `remove` / `modifyHash` tests (gaps from `remove.js`), THEN the suite SHALL test no-op on empty, removing from a single-entry map preserving the original, removing one of two entries preserving the original, removing one of two hash-0 colliding entries preserving the original, removing an absent key from a hash-0 collision returning the same map reference, removing with a custom constant hash function, a 57-key insert and shuffled remove asserting all removed keys are `Nothing` and all remaining keys are `Just` after each step, removing an absent key returning the same map reference, and a 100-key specific permutation removal down to empty.
11. WHEN running `set` / `modifyHash` tests (gaps from `set.js`), THEN the suite SHALL test adding to an existing map preserving the original, overwriting a middle entry preserving the original, using a custom hash function via `makeWith`, using a custom key equality function via `makeWith`, a 57-key unordered insert, an `'A'..'z'` ordered insert, and same-value `set` returning the identical map reference for single-entry, 3-entry, and hash-0 collision maps.
12. WHEN running `get` / `getHash` tests (gaps from `tryGet.js`), THEN the suite SHALL test `Nothing` on an empty map and 57-key explicit-hash (`0..56`) array-node `getHash` hits and misses.
13. WHEN running `values` tests (gaps from `values.js`), THEN the suite SHALL test an empty map, a single-entry map, a hash-0 collision, duplicate values (`[3, 3]`), and a 57-key insert sequence (order-independent).

## R4. Conventions and validation

As a package maintainer, I want the new tests and implementation changes to follow repository conventions and pass validation before merge.

### Acceptance criteria

1. WHEN new tests are added, THEN they SHALL reside in `packages/base/test/collection/immutable/hashMap.test.ts` and follow `@fncts/test` conventions (`suite`, `.assert()`, `strictEqualTo`, `deepEqualTo`, `isTrue`, `isFalse`, `isJust`, `isNothing`, and no Vitest `expect()`).
2. WHEN implementation is complete, THEN `pnpm build` and `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run` SHALL pass with zero errors.
