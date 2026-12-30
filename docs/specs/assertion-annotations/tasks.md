# Tasks: Assertion annotations

[Requirements](./requirements.md) · [Design](./design.md) · [Detailed file inventory](../../designs/27-12-2026.assertion-annotations.md#5-affected-files-interfaces-and-compatibility-or-data-changes)

Work in order. Paths are relative to `packages/test` unless noted. Run validation commands from the repository root.

## 1. Separate renderer helpers

- [x] 1.1 Extract shared code from `src/control/TestRenderer/formatters.ts` into `internal.ts` in the same directory.
  - Move the input type ID, input class, guard, `renderParamEquals`, `renderEquals`, `unwrapChainOrWrap`, `nonEmptyTail`, `formatSatisfiedPhrase`, and `formatHeaderWithChild`. Import assertion values from `../../data/AssertionValue/definition.js`.
  - Add optional `diffOptions` to `AssertionFormatterContext`. Keep existing public symbols available through `formatters.ts` and exclude `internal.ts` in `src/control/TestRenderer.ts` codegen. Check that no new helper is publicly exported.
  - _Requirements: R4.4–5, R5.2_

## 2. Add ordered storage and typed keys

- [x] 2.1 Create `src/data/AssertionAnnotationMap.ts` with a type-only key import.
  - Implement `empty`, `get`, immutable `annotate`, and ordered `combine`. Move replaced keys to the end and merge previous before incoming.
  - Implement size and ordered key/value comparison using `Iterable.corresponds` and the supplied equality context. Verify against the cases in 4.1 once keys exist.
  - _Requirements: R2.1–5_
- [x] 2.2 Create `src/data/AssertionAnnotation.ts`.
  - Define the key type, variance, type ID, guard, hashing, equality, formatter signature, payload types, and tags. Declare the tsplus type and companion and all five static keys.
  - Use incoming values for built-in merges. Reuse the existing equality and extracted rendering helpers; delegate `Format` to its callback. Verify the key module does not depend on the renderer barrel.
  - _Requirements: R1.2, R1.4, R2.3, R4.3–5_

## 3. Migrate assertion execution and rendering

- [x] 3.1 Update `src/control/{AssertionIO,Assertion}/definition.ts` and add `src/control/AssertionIO/internal.ts`.
  - Default the map only in `AssertionIO`. Forward the optional map from `Assertion`.
  - Implement `rewriteAnnotatedResult` with lazy identity-based rewriting. Preserve value, expression, source location, and unrelated children. Exclude the helper in `src/control/AssertionIO.ts` codegen.
  - _Requirements: R1.1, R3.2–4, R5.2_
- [x] 3.2 Migrate `src/control/{AssertionIO,Assertion}/api.ts`.
  - Update `make`, `direct`, equality, `and`, `or`, `label`, and `not` where defined. Add both tsplus pipeable `annotate` operations. Share the pure rewrite helper and use `IO.map` on the effectful path.
  - _Requirements: R1.1–3, R3.1–4, R4.5_
- [x] 3.3 Switch `src/control/TestRenderer/formatters.ts` to annotation dispatch.
  - Replace `assertionMetaFormatter` in place with `assertionAnnotationFormatter`. Use `order.findLastMap` and preserve recursive and generic fallback. Thread diff options through both failure details and standalone input extraction.
  - Delete `src/data/AssertionMeta.ts`. Run ESLint codegen for `src/data.ts` and both modified control barrels. Check for stale metadata references, leaked helpers, or changed public formatter exports.
  - _Requirements: R1.4, R4.1–5, R5.1–2_

## 4. Verify behavior in `test/renderer.test.ts`

- [x] 4.1 Test map semantics and public types.
  - Check missing and present keys, immutable updates, replacement precedence, and right-map order. Expect `a,b` from a comma-joining key for both repeated annotation and map combination. Check built-in replacement.
  - Under strict and deep equality, compare independent maps, unequal sizes, changed values, and opposite orders. Test colliding keys such as `FF` and `aA` with histories `A,B` and `B,A,B` ending in equal values and order.
  - Import both runtime modules. Check exact synchronous and effectful return types and use `@ts-expect-error` for mismatched values on both receivers.
  - _Requirements: R1.1–4, R2.1–5_
- [x] 4.2 Test propagation, laziness, and execution count.
  - Check expression and source location retention. Verify `.test(...)` on annotated `Assertion.direct` does not evaluate a deferred result.
  - Preserve inner equality for labeled `isJust(deepEqualTo(2))` on `Just(1)` with a non-formatting annotation. Check `Nothing()` failure, empty `every` success, and negated `every` for duplicate frames.
  - Run a failing labeled `AssertionIO` with a custom annotation through `assertIO`. Check the rendered result and exactly one effect execution.
  - _Requirements: R3.1–4, R4.3, R4.5_
- [x] 4.3 Test dispatch and existing output.
  - Override `deepEqualTo` with `Format`. Test a custom formatter alone and inside `isJust`, `not`, and `label`.
  - Verify newest-first dispatch, re-annotation, skipping non-formatting keys, stopping at the first match, and `Nothing()` fallback to earlier keys, recursive rendering, and generic rendering.
  - Check diff options for standalone values and failure details. Keep existing renderer expectations unchanged.
  - _Requirements: R4.1–5_
- [x] 4.4 Run the following commands in order and confirm each succeeds.
  1. `pnpm build`
  2. `pnpm --filter @fncts/test circular`
  3. `pnpm build-pack && CI=1 pnpm --filter @fncts/test test run`
  - _Requirements: R5.3_
