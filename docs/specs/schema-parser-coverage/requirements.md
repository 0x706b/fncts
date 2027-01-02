# Requirements: Schema parser coverage

Schema users need to distinguish decoding encoded input from validating an already decoded value. Maintainers need tests that detect a reversed parser, a failure at the wrong stage, or lost error details. The original coverage analysis identified these gaps by inspection, not by a line or branch percentage.

## R1. Transformations

- When either `transform` or `transformOrFail` converts between a decimal string and a number, the tests shall independently demonstrate that decoding `"42"` returns `42` and encoding `42` returns `"42"`.
- When input validation, the callback, or output validation fails, the parser shall report the original input, the failing transform, the corresponding stage, and the nested cause. In that order the decode stages are `Encoded`, `Transformation`, `Type`. The encode stages are `Type`, `Transformation`, `Encoded`. The tests shall exercise all six cases.

## R2. Public parser functions

- When a caller passes `unknown` to `decodeMaybe` on `Schema<A>`, the result type shall be `Maybe<A>` regardless of the input type. The result shall equal `decode(input, options).toMaybe`.
- When a caller uses `encodeMaybe`, the result shall equal `encode(input, options).toMaybe`. When a caller uses `asserts`, it shall accept values of the decoded type that satisfy the schema and throw an `Error` with the formatted parse failure for invalid values.
- When the schema converts strings to numbers, `decodeMaybe("42")` shall return `Just(42)` and `decodeMaybe(42)` shall return `Nothing`. `encodeMaybe(42)` shall return `Just("42")`. `asserts` shall accept `42` and reject `"42"`. Tests shall cover success, failure, and option forwarding for all three functions, including ordinary schemas.

## R3. Recursive and nested inputs

- When a lazy schema encodes a finite tree, the parser shall encode transformed values at each depth and identify the path to an invalid nested value.
- When a nested struct and tuple contain multiple errors, both directions shall report the first error by default and all errors with `allErrors: true`. Each error shall retain its key or original index. Each container's partial output shall contain only successfully processed children, in traversal order for tuples.
- When a record key fails its index signature, the parser shall identify that key and skip its value. When a valid key has an invalid value, the parser shall report the value failure at that key. Both directions shall respect first-error and `allErrors` modes and retain successful entries.

## R4. Collection encoders

When a caller encodes a List, Conc, Set, HashSet, Map, or HashMap, the parser shall use the child encoder. If an element, member, key, or value fails, the error shall identify its original index, member, or entry key and retain the child failure. Each map suite shall distinguish key failures from value failures.

## R5. Parser reuse

When `parserFor` receives the same AST and direction twice, it shall return the same parser. When callers request both directions, each parser shall perform its own operation regardless of which direction the caller requests first.

## R6. Change limits and validation

The planned public change is R2's `decodeMaybe` correction. If a test exposes another violation of R1 through R5, the implementation shall include only the fix necessary to satisfy that requirement and retain the regression test. If a fix needs a different contract, stop for approval. Preserve local work, including `docs/specs/schema-parser-fixes/`. Exclude new APIs, dependencies, coverage thresholds, private cache inspection, and unrelated refactors. The build, package build, and schema tests shall pass in the order in [the design](design.md#validation-r6). See [tasks](tasks.md) for implementation order, including the R7 title changes.

## R7. Descriptive test names

When a test title under `packages/schema/test/` begins with `success` or `failure`, regardless of case, the revised title shall name the operation, scenario, and expected result instead. New tests shall follow the same rule. The suite shall contain no remaining titles with either prefix. A rename alone shall preserve the test body and assertions. R1 through R5 still require their specified test changes.
