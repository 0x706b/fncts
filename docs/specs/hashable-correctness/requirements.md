# Requirements: Hashable correctness and query cache isolation

Status: Draft for review. This spec does not authorize implementation.

[Design](./design.md) · [Tasks](./tasks.md)

## Scope

Cover findings 1–11 in the Hashable review. A hash selects where to look for a key. Equality decides whether the key matches. Different values can have the same hash (a collision). Equal supported keys must have the same hash.

Assume keys and their contents stay unchanged while in use. The structural cases below cover ordinary and null-prototype records with enumerable string keys, arrays, native maps and sets, and combinations of these with primitive values. Custom equality and hash implementations remain responsible for agreeing with each other.

## R1. Ordered arrays and numbers (findings 1, 2)

As a collection user, I want common keys to spread across the map instead of collecting in one bucket.

1. WHEN hashing an array THEN `Hashable` SHALL include every position in order, including the first and last, and preserve the empty-array result.
2. WHEN hashing `[1, 3]`, `[2, 3]`, and `[3, 1]` THEN the three example hashes SHALL differ. A hole SHALL hash like `undefined` at the same position.
3. WHEN hashing numbers THEN the result SHALL be a finite integer. The pairs `0.25` and `0.75`, and `2 ** 32` and `2 ** 32 + 1`, SHALL each produce distinct results.
4. WHEN hashing `0` and `-0` THEN the results SHALL match. Repeated hashes of `NaN`, either infinity, and `Number.MAX_VALUE` SHALL be stable.

## R2. Deep keys (findings 3, 6)

As a `HashEq.StructuralDeep` user, I want to retrieve a value with an equivalent key built in a different order.

1. WHEN two acyclic records differ only in property insertion order or in whether they use `Object.prototype` or a null prototype THEN they SHALL hash equally.
2. WHEN two native maps contain equivalent key-value pairs or two native sets contain equivalent elements in different insertion orders THEN they SHALL hash equally, including nested records and arrays.
3. WHEN an immutable `HashMap` uses `HashEq.StructuralDeep` THEN an equivalent reordered key SHALL retrieve, replace, and remove the original entry. Replacement SHALL NOT increase the size.
4. WHEN native map entries are hashed THEN each value SHALL contribute together with its own key. Ordered arrays and explicit iterators SHALL retain order-sensitive hashing.

## R3. Stable results and safe traversal (findings 4, 5, 11)

As a caller, I want hashing to leave unchanged keys usable, even after a failed traversal.

1. WHEN callers alternate `Hashable.unknown`, `object`, and `plainObject` on an ordinary record THEN each SHALL return the same completed hash, regardless of call order. Direct array hashing SHALL agree with generic hashing for ordinary arrays.
2. WHEN a built-in traversal visits an enumerable record property THEN it SHALL read its value at most once per visit, including when the value has a cached hash of zero.
3. WHEN an array, record, native map, or native set refers to itself directly or through another supported container THEN hashing SHALL terminate without recursive overflow and SHALL return a repeatable result independent of the first root hashed.
4. IF a property read or nested hash throws THEN the caller SHALL receive the original error. A later call SHALL retry without seeing a temporary or partial result.
5. WHEN an acyclic value's custom hash delegates to `Hashable.plainObject(this)` as in `Data.ts` THEN the helper SHALL hash the fields without replacing the custom hash or mistaking the delegation for a cycle.

## R4. Query cache isolation (finding 7)

As a query user, I want only equivalent requests to share a cached result.

1. WHEN two `SimpleRequest` instances have the same concrete class, ordered constructor field names, and strictly equivalent field values under `Equatable.strictEquals` THEN they SHALL compare equal and share a cache entry.
2. IF the concrete class, ordered names, or any field value differs THEN the requests SHALL compare unequal and use separate cache entries even when their hashes match. This includes base and derived classes in both comparison directions.
3. WHEN compared with an unrelated value THEN a request SHALL return false without hashing that value.

## R5. Iterators and symbols (findings 8, 9)

As a library user, I want a lookup to leave my input stream intact and temporary symbols eligible for collection.

1. WHEN generic hashing encounters a generator or unsupported iterable without a custom hash THEN it SHALL NOT call its iterator factory or `next()`. Repeated hashes of the same instance SHALL agree.
2. WHEN callers explicitly use `Hashable.iterator` on a finite iterator THEN it SHALL consume the remaining values in order. Existing custom hash implementations SHALL retain precedence over generic iterable handling.
3. WHEN hashing local, registered, or well-known symbols THEN direct and generic hashing SHALL agree for the same symbol. The library SHALL NOT retain a strong reference to a local symbol solely because it was hashed.
4. WHEN hashing a batch of 256 fresh `Symbol()` keys and a separate batch of 256 fresh `Symbol("same")` keys THEN each batch SHALL produce more than one hash. Each key SHALL retrieve its own value from a default immutable `HashMap`.

## R6. Regression coverage (finding 10)

As a maintainer, I want failures to be visible through public APIs.

1. WHEN the affected suites run THEN they SHALL exercise R1–R5, including real deep-map operations and query cache reuse under forced collisions.
2. WHEN tests check hash quality THEN they SHALL use specific examples, not assume all unequal values have different hashes or depend on random output, timing, or garbage collection.

## Limits

Hashing non-registered symbols requires Node.js 20+ or equivalent weak symbol key support. No public signature changes, persistent hash format, new dependencies, changes to `Equatable`, or redesign of collections. Exact hash numbers can change. R3.3 covers only cycles made entirely of built-in containers. Cycles through custom `Symbol.hash` implementations, including `DataClass`, `TaggedClass`, and `struct` from `Data.ts`, are out of scope and can still overflow the stack. This work does not cover mutation after hashing, arbitrary user code that recurses or never returns, or unbounded nesting depth. Only the explicit iterator API promises to consume arbitrary iterators.
