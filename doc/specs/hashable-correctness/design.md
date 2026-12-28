# Design: Hashable correctness and query cache isolation

Status: Draft for review. [Requirements](./requirements.md) · [Tasks](./tasks.md)

## Overview

Keep the public `Hashable` operations and TypeScript Plus annotations. Change the private helpers in `packages/base/src/data/Hashable/hash.ts` and the equality method in `packages/query/src/Request.ts`. No new runtime dependencies or collection formats are needed.

`HashEq.StructuralDeep` in `packages/base/src/data/HashEq.ts` combines `Hashable.unknown` with `Equatable.deepEquals`. The comparator in `Equatable/fast-equals.ts` ignores insertion order for records, native maps, and native sets. The immutable `HashMap` uses the hash to select candidates before calling equality. A mismatch here cannot be fixed by comparing candidates more carefully.

The query cache has the opposite problem. `Cache.Default.lookup` in `packages/query/src/Cache/api.ts` uses a default immutable map. `SimpleRequest` currently accepts a matching hash as proof of equality. Fix that independently of hash distribution.

## Decisions

### 1. Mix ordered values in sequence (R1)

Return `h`, not the repeatedly divided `n`, from `_hashNumber`. Handle non-finite values explicitly. Keep integer coercion, fractional mixing, the large-number loop, and final `optimize` at the existing public boundary. Check `0xffffffff - 1`, `0xffffffff`, and `0xffffffff + 1` against the intended mixing calculation. These values need not all have different hashes.

Keep the array seed `6151`. For each index in ascending order, combine the running hash with the element hash. Do not skip holes. Keep `_hashIterator` ordered and consuming. Do not allocate an intermediate array.

### 2. Match the order rules of deep equality (R2, R3)

At the record branch of `_hashObject`, read `constructor` once into `ctor`. Use `ctor === Object || ctor == null` instead of `isPlain` to match `Equatable/fast-equals.ts`. This includes `Object.create(null)` records. Leave the shared `isPlain` predicate unchanged for other callers.

For records, sort `Object.keys` before combining each name and value. Read the property once and pass the value to the normal dispatcher. Remove the extra nested `CACHE.get` and its truthiness test. Reuse any property value already read during dispatch, notably `valueOf` or `constructor`; do not invoke an enumerable getter twice to classify and then hash the same record.

Handle native `Map` and `Set` before the generic iterable fallback. For a map, combine the key hash and value hash in that order to form one entry hash. For a set, use the element hash. Add contributions with 32-bit integer wrapping, then combine with the collection kind and size. Addition ignores insertion order and preserves repeated contributions. Do not sort arbitrary object keys or combine map keys and values in separate passes.

Keep the raw and optimized hash boundaries consistent for direct and generic entry points. Changing hash values can change collection iteration order. Do not update snapshots until the difference is traced to the new hash.

### 3. Separate active traversal from completed hashes (R3)

Keep `CACHE` as a weak map of completed results. Remove the random placeholder from `_hashPlainObject`. Use one traversal-local active set for built-in containers. Pass it through nested built-in calls, including map keys and values. Allocate it only when traversing a container.

- On a completed cache hit, return the stored number, including zero. Do not use an identity hash from an unrelated helper as a structural result.
- On entry to a built-in container, check for an active ancestor. On a repeat, signal a cycle to the enclosing structural traversal. Always remove active entries on exit, including exceptions.
- On success, cache a completed result only under the matching dispatch policy. Direct `plainObject` and `array` calls use the same traversal rules but must not overwrite an object's custom hash. Keep custom dispatch outside the built-in active check so an acyclic `Data.ts` value can delegate to `plainObject(this)`. That public call starts a new traversal. It cannot detect a cycle that crosses the custom hash boundary.
- On a cycle, use a fixed fallback hash for the affected traversal rather than mixing a random placeholder into a partial result. Propagate the cycle to all enclosing built-in containers. Do not cache partial results or treat a cached cycle fallback as an ordinary child hash. The simplest policy is not to cache cycle-dependent results. Completed acyclic siblings remain valid.
- On a user exception, propagate the original error. Do not convert it into a cycle result. A shared child in two sibling positions is not a cycle.

This trades distribution on cyclic keys for stable results without a graph canonicalization algorithm. A constant used only at the back edge can make the result depend on which node was hashed first.

### 4. Compare requests, not hashes (R4)

Follow the existing `CaseClass` contract in `packages/base/src/data/CaseClass.ts`. Require the same concrete prototype, then delegate to the inherited equality method for ordered `CaseClassTypeId` names and `Equatable.strictEquals` values. Guard unrelated values before inspecting their prototype. The exact prototype check prevents the inherited `instanceof` test from accepting a derived instance in only one direction.

Keep the request hash fold. Equal requests already visit equal fields in the same order. Collisions across request classes or field names are safe after equality is fixed. No changes to `Cache`, `CompletedRequestMap`, or `HashMap` are necessary.

This choice preserves case-class conventions, not deep equality for independently allocated arrays. Two requests with separate array instances no longer share an entry solely because the arrays hash alike. Confirm this behavior during review.

### 5. Do not consume unknown iterables (R5)

Preserve explicit custom hashes, arrays, and native maps and sets. For other iterables use the existing object identity fallback without invoking `Symbol.iterator`. Apply this before treating an iterable object literal as a record. Leave explicit `Hashable.iterator` and the custom hashes of fncts collections unchanged. Arbitrary iterable contents are not a supported deep-key format.

### 6. Release local symbols (R5)

Remove `SYMBOL_CACHE`. In `_hashUniqueSymbol`, read `const key = Symbol.keyFor(sym)` first. If `key !== undefined`, return `_hashString(key)`. This includes `Symbol.for("")`. Registered symbols cannot be weak keys.

For local and well-known symbols, reuse `CACHE`, the existing `WeakMap<any, number>`. Return a cached number, including zero. On a miss, assign `_current++` as for object identity, store it in `CACHE`, and return it. Both public paths share this helper. The counter avoids random test outcomes; the final optimized hashes can still collide.

`@fncts/io` uses anonymous symbols for broadcast subscribers (`Stream/api.ts`) and layer memoization (`Layer/definition.ts` and `Layer/MemoMap.ts`). Hashing descriptions would put every anonymous key in one bucket, making a sequence of insertions quadratic. Weak identity keys avoid that common collision without retaining dead symbols.

This path requires Node.js 20+ or another runtime that supports non-registered symbols as weak keys. Keep `packages/config/tsconfig.base.json` unchanged. Its libraries do not declare `WeakMap<symbol, number>`, but the existing cache accepts these keys. No runtime fallback or change to package engine declarations is planned.

## Cost and failure boundaries

For a first traversal, arrays, sets, and maps take linear work in their contents. Sorting a record with `k` fields takes `O(k log k)` comparisons and `O(k)` key storage. Active traversal state grows with nesting depth. Repeated acyclic object lookups reuse completed hashes. A very deep acyclic value can still exceed the JavaScript call stack. The cycle fallback does not promise good distribution for collections composed entirely of cyclic keys.

## Verification (R6)

Use the repository's `suite` and assertion helpers. Keep test state local. Exercise public APIs, not private cache contents. Run both directions of equality and both insertion orders. Check cache reuse through `Cache.lookup` and compare the returned references. Use a test-only constant hash to force collisions even after the array and number fixes. Verify the symbol retention policy by inspecting ownership, not by waiting for garbage collection.

The [task list](./tasks.md) gives the fixtures, target files, and validation commands for each decision.
