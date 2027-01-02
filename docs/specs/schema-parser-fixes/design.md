# Design: Schema parser fixes

Status: Approved approach. Planning only. [Requirements](./requirements.md) · [Tasks](./tasks.md)

## Overview

`packages/schema/src/Parser/api.ts` calls `parserFor` for decoding and encoding. In `Parser/interpreter.ts`, `goMemo` caches parsers separately for each direction. `go` builds a parser for each kind of schema node. `Guard.ts` builds boolean tests and delegates template matching to the parser. Keep these entry points, caches and public types. Paths below start at `packages/schema/src/`.

## R1. Object output

The `TypeLiteral` branch uses ordinary assignment both to track declared keys and to write successful values. On ordinary objects, assignment to `__proto__` can invoke an inherited setter. Use `Object.create(null)` for the parser's internal `expectedKeys` table. Keep own-property tests, including the test that skips declared keys in the index loop.

Keep `{}` for output because callers expect ordinary objects. Use one local write operation for declared and indexed values. For `__proto__`, call `Object.defineProperty` with the parsed value and `enumerable`, `writable` and `configurable` set to true. Use assignment for other keys. Apply the same writes to partial output in errors. Keep the existing missing, unexpected and invalid key paths.

## R2. Consecutive encoder predicates

The encode branches for `Refinement` and `Validation` each compile `from.getTo` and `from` as encoders. `AST.getTo` retains inner filters and brands, so both paths repeat their work. Do not change `getTo` for other callers.

1. At parser construction, route both encode branches to the same chain builder. Follow `from` through consecutive `Refinement` and `Validation` nodes. Stop at the first other node, called the base. Do not enter a transform, declaration, lazy node, tuple or field.
2. Compile `goMemo(base.getTo, false)` and `goMemo(base, false)` as in the existing single-wrapper path. Build the wrapper steps once, in reverse traversal order. Use `Refinement.decode` on its original node. Extract the current `validateAll` logic into a node-specific parser shared with decoding. Keep the original `from`, annotations and ordered list of failed brands for `AST.createValidation`.
3. At runtime, pass the input and options through the decoded-form parser, then through the steps from inner to outer. Pass each successful value to the next step. Return the first failure unchanged. Within one brand group, collect all missed brands only when `allErrors` is true. Do not aggregate across wrappers.
4. On success, call the base encoder once with the final value and options. Keep its result, including transformation errors. Leave the decode path's ordering and error wrapping intact.

The call limit applies to each occurrence in the collected chain, not to work inside the two base parsers. This avoids a new global cache or changes to other schema kinds. A predicate with side effects will run fewer times.

## R4 and R3. Union lookup

`AST.getSearchTree` indexes member lists by property name and then by the text of the tag. Create the outer `keys` table and every `buckets` table with `Object.create(null)`. Keep the existing table shape, literal lists, candidate order and fallback list. This removes inherited entries without changing how callers enumerate keys.

Share an internal lookup in `utils.ts` between the `Union` branches of the parser and guard. It takes a bucket table and an unknown tag and returns the matching list of nodes or `undefined`. Only convert `null`, strings, numbers, booleans and bigints to text, as defined by `AST.ts`'s `LiteralValue`. Look up only own entries. Never coerce an object. Keep the actual member tests because `1` and `"1"` share a bucket.

Treat an unsupported tag like an absent bucket, not an absent property. Keep the parser's existing error for a wrong tag with the original input value. Continue other lookups and fallback attempts in both callers. Return the first success or the existing final failure or `false`. Do not catch arbitrary exceptions from user code.

## R5. Template text

`utils.ts` inserts `ast.head` and each `span.literal` directly into `getTemplateLiteralRegex`. Escape regular expression metacharacters, including backslashes, in each fixed fragment before concatenation. Use a local string replacement that works on the project's supported runtimes. Do not escape the generated patterns for slots or the anchors. `Guard.ts` already reuses this parser. A literal dot will no longer match another character.

## R6. Fixed tuples

In `Parser/interpreter.ts`, enter the extra-index loop only when there is no rest schema and `isUnexpectedAllowed` is not true. Remove the inner option test. Leave the common final result in place so that accumulated errors from declared elements survive. Do not alter rest or tail parsing.

## R7. Empty type literals

In `Parser/interpreter.ts` and `Guard.ts`, require that the input is neither `null` nor `undefined` in the empty `TypeLiteral` branch. Align the type predicates with `NonNullable`. Do not use a truthiness or object test. Callers that pass `undefined` will now get a type failure or `false`.

## Test strategy and limits

Use the existing suites under `packages/schema/test/Schema/`. The [task list](./tasks.md) pairs each source change with its fixtures and expected results. Exercise decoding and encoding for parser cases and the public guard for R3–R5 and R7. Count predicate calls rather than timing them. Use a getter that throws to detect a read of an ignored element. Run the repository build and package tests in the order in task 8.

No migration, new dependencies or public signatures are needed. This plan does not change template slot syntax, remove repeated work across different schema kinds, or protect arbitrary access to getters and proxies.
