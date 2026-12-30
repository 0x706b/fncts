# Tasks: Hashable correctness and query cache isolation

Status: Planned. Do not start until approved. [Requirements](./requirements.md) · [Design](./design.md)

Add each regression case before changing its implementation. Keep all tasks unchecked until the corresponding assertions pass. Unless noted, source changes belong in `packages/base/src/data/Hashable/hash.ts` and tests in `packages/base/test/data/hashable.test.ts`.

- [x] 1. Protect the query cache from collisions (finding 7)
  - Create `packages/query/vitest.config.ts` following `packages/http/vitest.config.ts`. Use `aliases` from `@fncts/config/vitest-aliases` and include `build/test/**/*.test.js` so package and root runs discover the compiled suite.
  - Add `packages/query/test/request.test.ts`. Use a `SimpleRequest` subclass with a constant hash. Test distinct values, different field names and order, unrelated inputs, sibling classes, and base/derived comparisons in both directions.
  - In `packages/query/src/Request.ts`, guard the concrete type and reuse `CaseClass` equality. Check equal fields, a shared array reference, and distinct array references.
  - Verify `Cache.unsafeMake().lookup` allocates separate result references for unequal colliding requests and reuses the original reference for an equivalent request. Exercise the real cache, not a mock.
  - Requirements: R4, R6. Independent of the base fixes.

- [x] 2. Restore numeric and array mixing (findings 1, 2)
  - Create the base suite. Test empty, single-element, sparse, reordered, and same-suffix arrays. Compare direct and generic hashes.
  - Cover the R1 number pairs, signed zero, negative fractions, non-finite values, `Number.MAX_VALUE`, and the three values around `0xffffffff`. Check the boundary against the mixing rule, not a uniqueness assumption.
  - Return the numeric accumulator and fold array elements into the preceding result. Confirm existing integer and empty-array behavior.
  - Requirements: R1, R6.

- [x] 3. Protect completed hashes and handle cycles (findings 4, 5, 11)
  - Exercise both call orders of `plainObject`, `object`, and `unknown` with fresh records. Check that a previously inserted key stays retrievable. Test an acyclic `Data.ts` value whose custom hash delegates to the record helper.
  - Separate active traversal from completed results. Remove the temporary random write and redundant child lookup. Test a counting getter, a child with hash zero, a throwing getter followed by a successful retry, and a child shared by two fields.
  - On fresh records, count reads of enumerable `valueOf` getters returning a primitive and a function that returns `this`, and a `constructor` getter returning `Object`. Assert one read per getter during `Hashable.unknown`, including dispatch and field hashing.
  - Test self-referential arrays and records and a record/array cycle. Build fresh equivalent graphs and start at opposite roots. Assert stable results for each corresponding root and no stack overflow.
  - Requirements: R3, R6. Depends on task 2.

- [x] 4. Align unordered containers with deep equality (findings 3, 6)
  - Match the deep comparator's `constructor` check locally without changing `isPlain`. Sort record keys. Add native map and set handling using the traversal from task 3. Test empty containers, reversed insertion, nested values, swapped key-value associations, self-containing maps and sets, and a cycle through different container types.
  - In `packages/base/test/collection/immutable/hashMap.test.ts`, use `HashMap.makeWith(HashEq.StructuralDeep)`. For records, maps, and sets, verify deep equality, matching hashes, lookup, replacement without growth, and removal with a separately built key.
  - Repeat the deep-map checks with `{ a: 1 }` and `Object.assign(Object.create(null), { a: 1 })` in both insertion directions.
  - Verify ordered arrays and explicit iterators still distinguish the selected forward and reversed examples.
  - Requirements: R2, R3, R6. Depends on task 3.

- [x] 5. Leave unsupported iterables untouched (finding 8)
  - Replace implicit iteration with the identity fallback after supported container dispatch. Retain custom hash precedence.
  - Test a generator whose first value remains available, a throwing iterator factory, and an iterator whose `next` throws if called. Use these bounded checks instead of a test that can hang forever.
  - Check explicit consumption of a finite iterator, a custom hashable iterable, and repeated generic lookups of the same instance.
  - Requirements: R5.1–R5.2, R6. Depends on task 4.

- [x] 6. Remove strong retention of temporary symbols (finding 9)
  - Delete `SYMBOL_CACHE`. Check `Symbol.keyFor(sym) !== undefined` before any weak cache access and hash the registry key with `_hashString`. For other symbols reuse `CACHE` and assign `_current++` only on a miss. Keep the compiler targets unchanged.
  - Check repeated direct and generic calls for `Symbol()`, two local symbols with one description, `Symbol.for("")`, a named registered symbol, and `Symbol.iterator`. Verify both local symbols work as distinct map keys even if their hashes collide.
  - Exercise both 256-key batches in R5.4. Count distinct public hashes to catch a single collision bucket, then insert and retrieve each key in a default immutable `HashMap`. Do not use a timing threshold.
  - Inspect the implementation for strong references to local symbols. Do not depend on a garbage collection deadline.
  - Requirements: R5.3, R6. Independent of tasks 1–5.

- [x] 7. Validate all regression coverage (finding 10)
  - Check each R1–R5 criterion against the tests above. Confirm the forced collision still occurs after the hashing changes. Review any collection-order changes before accepting new expected output.
  - From the repository root run `pnpm build`, then `pnpm build-pack && CI=1 pnpm --filter @fncts/base --filter @fncts/query test run`.
  - Confirm both packages discover the new suites and all affected tests pass. Record any blockers separately from test failures.
  - Requirements: R1–R6. Depends on tasks 1–6.
