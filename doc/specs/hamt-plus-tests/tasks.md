# Tasks: Port hamt_plus tests to HashMap

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Update `HashMap` implementation

- [x] 1.1 Update `mapLeafOps.updateLeaf` in `packages/base/src/collection/immutable/HashMap/internal.ts`
  - Return `leaf` when `v === leaf.value || (v.isJust() && leaf.value.isJust() && v.value === leaf.value.value)`.
  - Confirm standalone and collision leaf identity preservation works without modifying `HashTrie.ts`.
  - _Requirements: R1.1, R1.2, R1.3, R1.4_

- [x] 1.2 Update `HashMap` mutation depth tracking in `packages/base/src/collection/immutable/HashMap/definition.ts` and `packages/base/src/collection/immutable/HashMap/api.ts`
  - Replace `public editable: boolean` with `public _editable: number` and add `get editable(): boolean { return this._editable > 0; }` in `definition.ts`.
  - Update `makeWith` (initial `_editable = 0`), `beginMutation` (`self._editable + 1`), `endMutation` (decrement `_editable` when `> 0`), and `setTree` (`map._editable`) in `api.ts`.
  - _Requirements: R2.1, R2.2, R2.3, R2.4, R2.5_

## 2. Port missing `hamt_plus` tests into `packages/base/test/collection/immutable/hashMap.test.ts`

- [x] 2.1 Add local test fixtures and helpers inside `suite("hamt_plus", ...)` in `packages/base/test/collection/immutable/hashMap.test.ts`
  - Add local `setHash` and `removeHash` helpers delegating to `modifyHash`.
  - Add order-independent comparison helper (for example, sorting copied arrays or `sameMembers`).
  - Add the `hamt_plus` fixture arrays: 57-key insert/remove arrays, 30-word array, and 100-key + permutation order arrays.
  - _Requirements: R4.1_

- [x] 2.2 Port `size` (`count.js`), `isEmpty` (`isEmpty.js`), `has` (`has.js`), and `get` / `getHash` (`tryGet.js`) gap tests
  - `size`: 57-key insert/remove sequence; 57-key explicit-hash (`0..56`) array-node insert/remove sequence.
  - `isEmpty`: 2-entry removal down to empty; 2-entry hash-0 collision removal down to empty; 57-key insert/remove sequence.
  - `has`: `false` on empty; `true` for stored `3`, `false`, `null`, `undefined`; alternating `'A'..'z'` char codes.
  - `get` / `getHash`: `Nothing` on empty; 57-key explicit-hash (`0..56`) array-node `getHash` hits and misses.
  - _Requirements: R3.1, R3.5, R3.6, R3.12, R4.1_

- [x] 2.3 Port `entries` (`entries.js`), `keys` (`keys.js`), `values` (`values.js`), `foldLeft` (`fold.js`), and `forEach` (`forEach.js`) gap tests
  - `entries`: empty iterator `.next().done` and `for..of`; single-entry `.next()` and `Array.from`; 3-entry `.next()` and `Array.from` (order-independent); 3-entry hash-0 collision `.next()` and `Array.from`; 20,000-entry value sum via `for..of`.
  - `keys`: empty, single-entry, hash-0 collision, and 57-key insert sequence (order-independent).
  - `values`: empty, single-entry, hash-0 collision, duplicate values (`[3, 3]`), and 57-key insert sequence (order-independent).
  - `foldLeft`: 20,000-entry value sum.
  - `forEach`: no-op on empty map; 20,000-entry value sum.
  - _Requirements: R3.2, R3.3, R3.4, R3.7, R3.13, R4.1_

- [x] 2.4 Port `set` (`set.js`), `modify` (`modify.js`), `remove` (`remove.js`), and `mutation` (`mutation.js`) gap tests
  - `set`: add to existing preserving original; overwrite middle preserving original; custom hash function (`makeWith`); custom key equality (`makeWith`); 57-key unordered insert; `'A'..'z'` ordered insert; same-value `set` returns identical map reference (single-entry, 3-entry, and hash-0 collision).
  - `modify`: update single entry preserving original; insert into empty; insert absent key into 2-entry map preserving original; modify colliding keys and insert third colliding key via `modifyHash`; standalone and collision cases with an equal-but-distinct key and a fresh `Just(storedValue)` through both `modify` and `modifyHash` asserting unchanged map, leaf, and stored representative key references; `NaN` cases contrasting original-wrapper `v => v` (preserved) against fresh `Just(NaN)` / `set(key, NaN)` (replaced).
  - `remove`: no-op on empty; remove from single-entry preserving original; remove one of two entries preserving original; remove one of two hash-0 colliding entries preserving original; removing absent key from hash-0 collision returns same map reference; remove with custom constant hash function; 57-key insert and shuffled remove verifying absent (`Nothing`) and remaining (`Just`) keys after each step; removing absent key returns same map reference; 100-key specific permutation removal down to empty.
  - `mutation`: multi-element insert into empty via `mutate`; nested `beginMutation.beginMutation` stepping through depths `0 -> 1 -> 2 -> 1 -> 0 -> 0`, then calling `beginMutation` again and verifying `editable === true` and in-place updates work; no mutation leak before `mutate` scope; no mutation leak after `mutate` scope; independent chained `mutate` calls (`h -> h1 -> h2`); 30-word batch insert followed by second 30-word batch insert (`x + x`); 30-word batch insert and full removal inside one `mutate`.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R2.1, R2.2, R2.3, R2.4, R2.5, R3.8, R3.9, R3.10, R3.11, R4.1_

## 3. Validate build and tests

- [x] 3.1 Run `pnpm build` and `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
  - Confirm zero type/build errors and all `@fncts/base` tests pass.
  - _Requirements: R4.2_
