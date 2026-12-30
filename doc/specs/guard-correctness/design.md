# Design: Guard correctness

Status: Approved approach. Implementation is not authorized. See [Requirements](./requirements.md) and [Tasks](./tasks.md).

## Selection and compatibility (R1, R3, R6)

`packages/base/src/data/Guard/definition.ts` lets callers widen a guard assignment. Keep that behavior. The compiler can also select a narrower implicit guard instead of building the requested union. The current output for `nullable` returns its input unchanged. Both record helpers use a string guard for `Derive<Guard<{}>>()`. A separate probe selected only `undefined` for `string | null | undefined`.

In `packages/base/src/data/Guard/api.ts`, retain the public guard values and static names. Replace their broad `@@ implicit` registrations with exported `@@ derive fncts.Guard<_>` rules that return the corresponding guard only for the exact primitive type. Cover string, number, boolean, bigint, null, undefined, unknown, and symbol. Use `isSymbol` from `packages/base/src/util/predicates.ts` for the symbol member of `PropertyKey`. Remove only the Guard `@@ implicit` annotations in `packages/base/src/data/{string,boolean,bigint}/instances.ts`. Number has no duplicate implicit Guard there.

Use a zero-argument rule with an impossible argument list for a mismatch: `[A] extends [T] ? [T] extends [A] ? [] : never : never`. The brackets test the whole type rather than each union member separately. A temporary declaration probe with priority 5 selected the right members with this test. `Check.IsEqual` lost the distinction between null and undefined in this probe. Leave the union and literal rules intact. Verify the real source build because the probe only tested selection against copied declarations.

Compose `nullable` directly with `deriveUnion(base, _null, _undefined)`. Use the supplied value guard directly in explicit record and collection helpers. Do not ask the compiler to reconstruct an already supplied guard. Callers can still supply narrower implicit guards. The built-in guarantees do not override those choices.

## Object inputs (R2, R3, R6)

Use `isRecord` from `packages/base/src/util/predicates.ts` at both object entry points. This rejects arrays and functions but accepts objects without a prototype. Reuse Schema's behavior, not its package. `packages/schema/src/Guard.ts` uses an own-property test and `packages/schema/src/utils.ts:getKeysForIndexSignature` distinguishes string and symbol keys.

- Share one field validator across `deriveStruct`, `struct`, and `partial`. Pass required and optional guard maps separately. Visit each map's own keys with `Reflect.ownKeys`. Use `Object.prototype.hasOwnProperty.call` on the input before reading a field. Reject an absent required field. Skip an absent optional field or an optional value of `undefined`. Test all other declared values and ignore extra fields. In the optional map use `Exclude<A[k], undefined>` instead of `NonNullable<A[k]>` so `null` survives.
- Share one value scan across `deriveDictionary`, `deriveRecord`, and `record`. Visit `Object.keys(input)` for both domains. For `PropertyKey` also visit `Object.getOwnPropertySymbols(input)`. Never use a derived `{}` guard for this boundary. Preserve the existing derived record call shape with key and value guards. The record type already fixes the key domain. Remove the duplicate `@@ static fncts.GuardOps record` line.

The stricter struct rules deliberately reject arrays and inherited required fields that previously passed. Inherited optional fields no longer influence the result. Do not copy Schema's unrelated empty type-literal special case or change `Guard.object`.

## Sequences (R4, R6)

Use `Array.isArray` and one indexed element loop for mutable, readonly, immutable, and non-empty arrays. Require length above zero only for non-empty arrays. Read each index as `packages/schema/src/Guard.ts` does. Native `every` skips holes. Return on the first failure. The scan uses constant extra space and visits each tested position once.

Keep the exact array eligibility tests on `deriveArray` and `deriveReadonlyArray`. Preserve `deriveImmutableArray` as a callable export but remove its competing derivation annotation and reuse the same loop. Keep `immutableArray` as a public entry point. A probe selected `deriveTuple` for a fixed readonly tuple, so this removes overlap rather than fixing a proven selection failure.

For `deriveTuple`, adapt `TupleReq` and `TupleOpt` from `packages/schema/src/Schema/derivations.ts` to produce two lists of guards. The current mapped tuple fails to derive an optional element. The probe emitted separate lists for `[string, number?]`. Keep a compatible one-list call for fixed tuples, for example by separating the annotated two-list rule from the existing callable helper. Route both lists and explicit `tuple(...components)` to the same runtime logic. Explicit components are all required.

Before reading any component, require `required.length <= input.length <= required.length + optional.length`. Apply the corresponding guard by position. Only optional positions bypass their guard for `undefined`. An explicit required guard can itself accept `undefined`. Unlike Schema, reject excess input even when the tuple has no rest element. Do not infer optionality from whether a guard accepts `undefined`.

## Validation and failure behavior (R5, R6)

`validation` currently indexes a mapped tuple with `[number]`, which gives a union. Intersect the brand markers with `Union.IntersectionOf` as in `packages/base/src/data/Branded/definition.ts`. Combine them with the base type once. Handle the empty list as the base type. Preserve inference for ordinary calls, including `Guard.validation()(Guard.number)`. If needed, infer the base at the returned function rather than from an empty argument list. Keep the base test before the validation loop and stop at the first failure.

Ordinary mismatches return `false`. Do not catch exceptions from user code or change the throwing `assert` API. No compiler, Schema, configuration, dependency, or persistence changes are part of this design.

## Test plan (R1–R6)

Create `packages/base/test/data/Guard.test.ts`. Use the base suite conventions and `.assert()` for runtime results. Exercise actual `Derive<Guard<T>>()` expressions as well as explicit constructors. The build must type-check the tests. Do not substitute hand-built evidence for a derived case.

| Requirement | Cases and expected results |
| --- | --- |
| R1 | Test each member and an unrelated input for every listed union. Test the primitive domains, `unknown`, a literal and its neighbor, an explicit nullable guard with a narrower predicate, and a widening assignment that still rejects a number. |
| R2 | Test own, inherited, missing, wrong, and extra fields, string and symbol maps, arrays, null, objects without a prototype, and a shadowed `hasOwnProperty`. Compare `{ x?: string \| null }` with a non-nullable optional field on absence, `undefined`, `null`, strings, and numbers. |
| R3 | Test `{}`, valid and invalid values, primitives, functions, arrays, inherited keys, hidden strings, and both visible and hidden symbols. Only `PropertyKey` records reject a bad symbol value. |
| R4 | Test empty, singleton, invalid, and sparse arrays with guards that accept or reject `undefined`. Test empty, fixed, and optional-tail tuples in mutable and readonly forms. For `[string, number?]` test lengths 0–3, a wrong second value, a hole, and explicit `undefined`. Test reversed elements and a required `number \| undefined` position that cannot be omitted. |
| R5 | Test zero, one, and two validations. Prove the inferred result type in both directions, not just assignment to a wider guard. Use distinct brands, successful and failing values, and counters to prove short-circuit behavior. |
| R6 | Inspect the exported names, registrations, shared loops, and annotation counts. Run the build and packaged tests in [Tasks](./tasks.md). |
