# Design: Port hamt_plus tests to HashMap

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).

## Overview

This design makes two targeted updates to `@fncts/base`'s immutable `HashMap` implementation and ports the missing test scenarios from all 13 `mattbierner/hamt_plus` test files into [hashMap.test.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/test/collection/immutable/hashMap.test.ts).

The two implementation updates align `HashMap` with `hamt_plus` semantics:

1. Returning the existing `LeafNode` (and therefore the original immutable `HashMap` instance) when a `Just` update carries a value strictly equal (`===`) to the stored `Just` value.
2. Tracking mutation nesting depth with a numeric `_editable` counter while keeping `map.editable` as a boolean getter.

## Architecture

Immutable `HashMap` delegates trie updates to the shared `modifyNode` engine in [HashTrie.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/src/internal/HashTrie.ts) using the `mapLeafOps` adapter in [internal.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/src/collection/immutable/HashMap/internal.ts).

No changes are required in `HashTrie.ts`:

- `modifyNode` already checks `current === child` on `IndexedNode` and `ArrayNode` branches and `list === node.children` on `CollisionNode` branches, returning the existing node reference when nothing changed.
- `setTree` in [api.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/src/collection/immutable/HashMap/api.ts) already returns `map` unchanged when `!map.editable && newRoot === map.root`.

Therefore, updating `mapLeafOps.updateLeaf` to return `leaf` on same-value `Just` updates automatically propagates identity preservation through standalone leaves, collision nodes, indexed nodes, array nodes, and `setTree`.

Similarly, changing `HashMap.editable` from a boolean field to a numeric `_editable` counter with a boolean `editable` getter stays localized to [definition.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/src/collection/immutable/HashMap/definition.ts) and [api.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/src/collection/immutable/HashMap/api.ts). All three `new HashMap(...)` call sites in the repository are inside `api.ts`.

## Components and Interfaces

### `packages/base/src/collection/immutable/HashMap/internal.ts`

In `mapLeafOps.updateLeaf`, expand the no-op check from `v === leaf.value` to also compare inner values when both `Maybe` instances are `Just`:

```ts
if (v === leaf.value || (v.isJust() && leaf.value.isJust() && v.value === leaf.value.value)) {
  return leaf;
}
```

### `packages/base/src/collection/immutable/HashMap/definition.ts`

Replace `public editable: boolean` with a numeric depth counter and expose `editable` as a read-only boolean getter:

```ts
constructor(
  public _editable: number,
  public edit: number,
  readonly config: HashEq<K>,
  public root: Node<K, V>,
  public size: number,
) {}

get editable(): boolean {
  return this._editable > 0;
}
```

### `packages/base/src/collection/immutable/HashMap/api.ts`

Update the four sites referencing `editable`:

- `makeWith`: `new HashMap<K, V>(0, 0, config, _EmptyNode, 0)`
- `beginMutation`: `new HashMap(self._editable + 1, self.edit + 1, self.config, self.root, self.size)`
- `endMutation`:
  ```ts
  if (self._editable > 0) {
    self._editable -= 1;
  }
  return self;
  ```
- `setTree`:
  ```ts
  if (map.editable) {
    map.root = newRoot;
    map.size = newSize;
    return map;
  }
  return newRoot === map.root ? map : new HashMap(map._editable, map.edit, map.config, newRoot, newSize);
  ```

### `hamt_plus` to `fncts` `HashMap` API mapping

| `hamt_plus` API | `fncts` `HashMap` API |
|---|---|
| `count()` / `size` | `map.size` |
| `entries()` | `map[Symbol.iterator]()` / `Array.from(map)` |
| `setHash(hash, key, value)` | `map.modifyHash(key, hash, () => Just(value))` |
| `removeHash(hash, key)` / `deleteHash(hash, key)` | `map.modifyHash(key, hash, () => Nothing())` |
| `tryGet(def, key)` / `get(key)` | `map.get(key)` (`isJust` / `isNothing`) |
| `tryGetHash(def, hash, key)` / `getHash(hash, key)` | `map.getHash(key, hash)` (`isJust` / `isNothing`) |
| `fold(f, z)` | `map.foldLeft(z, f)` |
| `make({ hash, keyEq })` | `HashMap.makeWith({ hash, equals })` |
| `delete(key)` / `remove(key)` | `map.remove(key)` |

## Data Models

- `_editable: number`: Non-negative integer mutation nesting depth (`0` means immutable; `>= 1` means mutable in place).
- `LeafNode.value: Maybe<V>`: Existing leaf wrapper; unchanged structurally.

## Decisions

### Decision: Same-value `set` identity via strict equality (`===`) in `mapLeafOps.updateLeaf`

**Context:** `set` wraps the value in a fresh `Just(value)`, so the existing `v === leaf.value` reference check always returns `false` on `set`.

**Options Considered:**

1. Compare inner values with `===` inside `mapLeafOps.updateLeaf` - Pros: Matches `hamt_plus` exactly, zero extra allocations, O(1) cost, leaves `set` and `modifyHash` consistent. / Cons: `NaN === NaN` is `false`, and structurally equal distinct objects are treated as distinct.
2. Compare inner values with `Equatable.strictEquals` - Pros: Handles `NaN` and `Equatable` types. / Cons: Diverges from `hamt_plus` semantics and adds structural comparison overhead to every `set` on an existing key.
3. Keep `updateLeaf` unchanged and adapt the test - Pros: No production code changes. / Cons: User explicitly requested updating `HashMap` to match `hamt_plus`.

**Decision:** Option 1.

**Rationale:** Directly matches `hamt_plus`, satisfies R1.1–R1.4 with a one-line change, and preserves representative key identity on no-op updates.

### Decision: Nesting counter `_editable: number` with boolean getter `editable`

**Context:** `hamt_plus` tracks nested `beginMutation` calls with a numeric counter, while `fncts` currently uses a boolean `editable` field.

**Options Considered:**

1. Replace the field with `public _editable: number` and add `get editable(): boolean` - Pros: Matches `HashSet`'s `_editable` naming style, keeps `map.editable` backwards-compatible as a boolean, and keeps existing tests unchanged. / Cons: Any external direct `new HashMap(true, ...)` call or `map.editable = ...` write would break (none exist in this repo).
2. Change `public editable: number` directly - Pros: One fewer property. / Cons: Breaking type change for every reader of `map.editable` (including `hashMap.test.ts`).

**Decision:** Option 1.

**Rationale:** Preserves public read compatibility while enabling nested `beginMutation` / `endMutation` scopes cleanly.

### Decision: Gap-fill inside `hashMap.test.ts`

**Context:** `hashMap.test.ts` already tests basic methods and a trie regression suite.

**Options Considered:**

1. Add a `suite("hamt_plus", ...)` block containing only the missing scenarios inside `packages/base/test/collection/immutable/hashMap.test.ts` - Pros: Single file for immutable `HashMap` tests, no duplicated coverage, clear provenance. / Cons: `hashMap.test.ts` grows longer.
2. Create a separate `hashMap.hamt.test.ts` file - Pros: Isolates the port. / Cons: Splits immutable `HashMap` coverage across two files.
3. Port all 13 suites including duplicate cases - Pros: 1:1 mirror. / Cons: Redundant maintenance and slower test runs.

**Decision:** Option 1.

**Rationale:** Matches the user's choice to add gap-fill tests into `hashMap.test.ts`.

### Decision: Order-independent assertions for string-hashed collections

**Context:** `HashEq.StructuralStrict` hashes strings differently from `hamt_plus`'s internal hash function, so iteration order for string keys differs.

**Options Considered:**

1. Sort collected keys, values, or entries before `deepEqualTo` when hashes are not explicitly pinned, and keep exact-order assertions only where order is deterministic from explicit hashes (for example, hash-0 collision order `['b', 'a', 'c']`) - Pros: Reliable and tests actual membership without coupling to string hash implementation. / Cons: Does not assert a specific string-hash ordering.
2. Assert exact `hamt_plus` string order - Pros: Literal port. / Cons: Fails under `HashEq.StructuralStrict`.

**Decision:** Option 1.

**Rationale:** Tests semantic correctness without relying on `hamt_plus`'s specific string hash function.

## Error Handling and Compatibility

- Calling `endMutation` on an already-immutable map (`_editable === 0`) is safe and leaves `_editable` at `0`.
- For a stored `NaN`, returning the original `Maybe` reference (`v => v`) hits the `v === leaf.value` short-circuit and preserves both the leaf and immutable map identity. Returning a fresh `Just(NaN)` (including via `set(key, NaN)`) skips the reference short-circuit, evaluates `NaN === NaN` as `false`, and replaces the leaf (matching `hamt_plus`).
- Direct `new HashMap(...)` constructor calls change their first argument from `boolean` to `number`. All constructor calls in the repository are inside `api.ts`.
- `map.editable` becomes a read-only `boolean` getter. No code in the repository assigns to `map.editable` outside `api.ts`.
- `HashMap.modify` insert callbacks continue to receive `Nothing()` rather than zero arguments.

## Testing Strategy

Add a `suite("hamt_plus", ...)` block in [hashMap.test.ts](file:///home/peter/dev/typescript-plus/fncts/packages/base/test/collection/immutable/hashMap.test.ts) with:

- Local helpers wrapping `modifyHash` (`setHash`, `removeHash`) and a helper for order-independent comparison (`sameMembers` / sorting).
- Local fixtures matching `hamt_plus`: the 57-key insert and remove arrays, the 30-word list, and the 100-key array plus permutation index array.
- Nested suites grouped by topic (`size`, `entries`, `foldLeft`, `forEach`, `has`, `isEmpty`, `keys`, `modify`, `mutation`, `remove`, `set`, `get`, `values`).
- All assertions using `@fncts/test`'s `.assert()` style (no Vitest `expect()`).

Validation commands from `AGENTS.md`:

- `pnpm build`
- `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
