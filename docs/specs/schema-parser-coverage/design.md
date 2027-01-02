# Design: Schema parser coverage

This plan addresses [R1 through R7](requirements.md). Paths below are relative to `packages/schema/` unless specified. Use the existing schema suites, parse error constructors, and assertions. Test the two directions separately because a round trip can hide matching errors.

## Transformation stages (R1)

`test/utils.ts` calls `decode` in both `expectSuccess` and `expectFailure`. Keep those helpers for decoding. In `test/Schema/transform.test.ts` and `transformOrFail.test.ts`, replace the misleading encode assertions with direct calls to `schema.encode(42)` and compare the right value with `"42"`. Keep the decode examples. Correct the names of callback failures described as destination failures.

`src/Schema/api.ts` implements `transform` with successful callbacks to `transformOrFail`. Use `transformOrFail` for the complete matrix. In `src/Parser/interpreter.ts`, the Transform branch validates the input, invokes the callback, then validates the result. Compare the full `TransformationError` from `src/ParseError/ParseError.ts` with the transform AST, original input, stage below, and exact cause.

| Failure | Decode | Encode | Fixture |
| --- | --- | --- | --- |
| Input | `Encoded` | `Type` | Supply a number instead of a string or a string instead of a number. Expect the input schema's type error. |
| Callback | `Transformation` | `Transformation` | Supply valid input and explicitly return `ParseResult.fail` with a known cause. |
| Output | `Type` | `Encoded` | Return success with a value that fails an output refinement. Expect the refinement error for that value. |

Use separate fixtures where needed. For example, decode `"-1"` into a negative number under a positive-number filter. For encode, return an empty string under a nonempty-string filter. Keep any type escape for malformed input local to that test.

## Public functions and compatibility (R2)

In `src/Parser/api.ts`, change the returned signature of `decodeMaybe<A>(schema: Schema<A>)` to `(input: unknown, options?: ParseOptions) => Maybe<A>`. Remove the inner type parameter that currently hides the schema type. Pass `schema.ast` instead of `schema.ast.getTo` to the existing `parseMaybe` helper. Keep the getter annotations, parser reuse, and option forwarding. Keep `encodeMaybe` and `asserts` contracts unchanged.

[Effect 3.14.21 ParseResult](https://github.com/Effect-TS/effect/blob/effect%403.14.21/packages/effect/src/ParseResult.ts) uses the full decoder for `decodeOption` and the type projection for `validateOption` and `asserts`. Follow this distinction, not Effect's entire interface. The old `decodeMaybe` validates the output. External callers that pass decoded numbers rather than encoded strings must use output validation instead, such as `asserts` if throwing is appropriate. No package callers were found. Do not add `validateMaybe`.

Add `test/Parser.test.ts`. Assert the R2 string and number examples and a failed encoder with an explicit callback error. Use a primitive schema for ordinary success and failure. Compare thrown error text with `ParseError.drawTree` for the output schema's failure. Use a struct with an extra property to contrast default rejection with `isUnexpectedAllowed: true` for each function. Assert the stripped result for the Maybe functions. Give an assertion function a named, explicit type if TypeScript requires it.

Add `test/Parser.types.ts` beside the runtime suite. Follow `test/Schema/derivations.types.ts` for compile-time assertions. Require exactly `Maybe<number>` for the transformed schema with `unknown` and string arguments. Reject inference of the input type or `any`. `tsconfig.test.json` includes `test/**/*`.

## Nested failures (R3)

- In `test/Schema/lazy.test.ts`, reuse the category tree pattern with a string-to-number field. Encode a root and child with numeric fields and compare with strings at both depths. Fail a child encoder and assert the field, child index, leaf key, and cause.
- In `struct.test.ts` and `tuple.test.ts` under `test/Schema/`, nest a fixed tuple in a struct and a struct in a tuple. Include successful siblings before and after failures. Compare the `TypeLiteralError` and `TupleError` trees in both directions with default options and `allErrors: true`. In default mode only successful predecessors remain. In aggregate mode include later successes too. Tuple output compacts successes but `IndexError` retains the input index. A failed child contributes its partial output to its own error, not to the parent's output.
- In `record.test.ts`, use a filtered string key and a different value schema. `src/utils.ts` enumerates string keys for a refinement. Put an invalid key first, then a valid key with an invalid value and a successful entry. Use a throwing getter on the rejected key to detect a value read. Inspect error fields without traversing that getter. In each direction test the two failures separately and together. Compare `KeyError` causes, order, and retained entries for both modes.

## Collections (R4)

Extend `test/Schema/{list,conc,set,hashSet,map,hashMap}.test.ts`. Exercise the native collection declarations in the corresponding `src/Schema/api/` modules, not the array or record adapters. Use string-to-number child transforms. Encode a valid numeric child to a string, then use a valid number whose encoder returns a known failure. This distinguishes the encoder from a decoder that rejects the number before the callback.

Assert `DeclarationError` around `IterableError`, then `IndexError` for List and Conc or `KeyError` for the original member in Set and HashSet. For each map, fail the key alone and then the value alone. Assert the original entry key and distinguish the nested causes. Use single-entry hash collections to avoid assumptions about iteration order.

## Directional reuse (R5)

In `test/Parser.test.ts`, call `parserFor` from `src/Parser/interpreter.ts` twice per direction on one transform AST and compare references within each direction. Run the decode and encode examples from R1. Repeat with a fresh AST and reverse the lookup order so the first fixture cannot warm the second. Do not inspect the maps inside `goMemo`.

## Descriptive test names (R7)

The current `test/**/*.test.ts` files contain 121 titles across 30 files that start with `success` or `failure`, including qualified names such as `success - decode`. Treat these counts as a baseline, not a quota. Read each body before naming the test. For example, the corrected `success - encode` case becomes `encodes the number 42 as the string "42"`. If a test covers several examples, describe their shared behavior. Keep names distinct within a suite.

Name the R1 through R5 cases as they change. Then rename the remaining matches without changing their bodies, fixtures, or assertions. Search all schema test titles again without regard to case and review the names against the assertions. A passing run alone cannot establish that a title describes the operation. Test-name filters that use old titles will need the new names.

## Validation (R6)

Keep the failing test for each confirmed violation and fix only the responsible code. If the expected behavior falls outside [the requirements](requirements.md), stop for approval. Preserve existing edits. Run from the repository root in order:

1. `pnpm build`
2. `pnpm build-pack && CI=1 pnpm --filter @fncts/schema test run`

Require both commands to succeed. Report any blocker separately from parser failures. No new dependencies, instrumentation, data migrations, or configuration changes are part of this plan.
