# Requirements: Schema derivations fixes

Status: Accepted as the basis for design and task planning. Implementation is not authorized.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).
Source: [Schema derivations fixes design](../../designs/25-12-2026.schema-derivations-fixes.md).
Compiler prerequisite: [tsplus derivation fixes](../../../tsplus/docs/tsplus/specs/tsplus-derivation-fixes/requirements.md) (commit `9bd7fbe22a`).

## Goal and scope

Fix the 18 derivation and interpreter findings identified in `@fncts/schema`, plus the pre-existing `Refinement` encode bug in `src/Parser/interpreter.ts`, while keeping the public API intact where possible and removing dead code and duplicated `Maybe`-field transform logic.

This document specifies observable behavior and acceptance criteria. Internal helper names and AST implementation structure belong to Phase 2 (Design).

## Terms and users

- A schema consumer derives schemas with `Derive<Schema<T>>()` or builds schemas with `Schema.*` combinators and runs `decode`, `encode`, `is`, `equals`, `show`, or `genFrom`/`genTo`.
- A package maintainer maintains `@fncts/schema`, its `@@ derive` rules, its interpreters, and its test suite.
- A nested transform is a `Schema` transform (such as `Conc`, `List`, `Maybe`, `Either`, `HashMap`, `Map`, `Set`, `HashSet`, or a struct with `Maybe` fields) placed inside another `Declaration` or transform schema.

## R1. Branded validation and refinement parsing

As a schema consumer, I want branded schemas and refined transforms to parse their base schema on decode and encode their base schema on encode so that invalid inputs never pass and transforms are not skipped.

### Acceptance criteria

1. WHEN a `Validation` schema decodes an input, THEN the parser SHALL decode `ast.from` before running `ast.validation`.
2. WHEN `ast.from` fails during `Validation` decode, THEN the parser SHALL return the failure without invoking `validation.validate` on the raw input (for example, `NonZero` rejects `"abc"` and `NonEmpty` fails on `null` without throwing).
3. WHEN multiple validations fail on a `Validation` schema AND `options.allErrors` is true, THEN the parser SHALL report all failed brands in `missedBrands`.
4. WHEN a `Validation` schema encodes an input, THEN the parser SHALL validate the decoded value against `ast.validation` and encode through `goMemo(ast.from, false)`.
5. WHEN a `Refinement` schema encodes an input, THEN the parser SHALL encode through `goMemo(ast.from, false)` instead of decoding with `goMemo(ast.from, true)`.
6. WHEN AST helpers (`getFrom`, `getTo`, `getCardinality`, `getWeight`, `getPropertySignatures`, `keysOf`, `partial`, and `getLiterals`) inspect an `AST.Validation` node, THEN each helper SHALL forward to `ast.from`.
7. WHEN a branded string or symbol key (such as `NonEmptyString = string & Brand.Valid<string, "NonEmpty">`) is used in `Record`, `Map`, or `HashMap`, THEN `IndexSignature["parameter"]`, `AST.createRecord`, `AST.getParameter`, and `utils.getKeysForIndexSignature` SHALL accept `ASTTag.Validation` by forwarding to `ast.from` instead of throwing `Unsupported key`.

## R2. Nested transforms through `Declaration` nodes

As a schema consumer, I want nested collection, `Maybe`, and `Either` schemas to decode and encode properly so that inner transforms do not run twice on already-decoded values.

### Acceptance criteria

1. WHEN `getTo` visits a `Declaration` node without a `Surrogate` annotation, THEN it SHALL recursively apply `getTo` to `ast.typeParameters`.
2. WHEN `getFrom` visits a `Declaration` node without a `Surrogate` annotation, THEN it SHALL recursively apply `getFrom` to `ast.typeParameters`.
3. WHEN a consumer decodes or encodes `Derive<Schema<Conc<Conc<string>>>>()`, `Derive<Schema<Maybe<Maybe<string>>>>()`, `Derive<Schema<List<List<string>>>>()`, or `Derive<Schema<{ a: Maybe<Conc<string>> }>>()`, THEN the schema SHALL round-trip valid inputs without re-running inner `from` parsers on already-decoded values.

## R3. Symbol keys in map and hash-map derivations

As a schema consumer, I want `Map` and `HashMap` record transforms to preserve symbol keys so that symbol entries are not silently dropped on decode.

### Acceptance criteria

1. WHEN `hashMapFromRecord` or `mapFromRecord` decodes an input record containing enumerable symbol keys, THEN the resulting `HashMap` or `Map` SHALL retain every enumerable string and symbol entry.
2. WHEN `Derive<Schema<Map<symbol, number>>>()` or `Derive<Schema<HashMap<symbol, number>>>()` decodes `{ [sym]: 1 }` and encodes the result, THEN the round-trip SHALL preserve the entry under `sym`.

## R4. Struct and record derivation boundaries

As a schema consumer, I want `deriveStruct` and `deriveRecord` to reject unsupported `number` index signatures at compile time and derive structs with optional fields cleanly under `tsplus`.

### Acceptance criteria

1. WHEN a consumer requests `Derive<Schema<Record<number, V>>>()`, `Derive<Schema<Record<number | "a", V>>>()`, or `Derive<Schema<{ a: V; [n: number]: V }>>()`, THEN `deriveRecord` SHALL NOT match the type.
2. WHEN a consumer requests `Derive<Schema<{ a: T; [n: number]: V }>>()`, THEN `deriveStruct` SHALL NOT match the type.
3. WHEN a consumer requests `Derive<Schema<Record<string, V>>>()`, `Derive<Schema<Record<symbol, V>>>()`, `Derive<Schema<Record<"a" | "b", V>>>()`, or `Derive<Schema<{ a: string; [x: symbol]: boolean }>>()`, THEN derivation SHALL succeed.
4. WHEN a consumer requests `Derive<Schema<{ a: string; b?: number }>>()` or `Derive<Schema<{ a: string; b?: number; [x: symbol]: boolean }>>()`, THEN `deriveStruct` SHALL compile under `tsplus` without failing on `undefined` in `IndexSignatures` or `MaybeKeys`, and SHALL decode objects both with and without `b`.
5. WHEN `Check.IsStruct` in `@fncts/typelevel` is used by `@fncts/base`, THEN its definition SHALL remain unchanged.

## R5. Optional tuple derivation

As a schema consumer, I want `Derive<Schema<[string, number?]>>()` to compile under `tsplus` and accept both omitted and `undefined` optional elements.

### Acceptance criteria

1. WHEN a consumer requests `Derive<Schema<T>>()` for a fixed tuple with optional trailing elements (such as `[string, number?]`, `readonly [string, (number | undefined)?]`, `[string?, number?]`, or `[string, number?, boolean?]`), THEN `deriveTuple` SHALL compile under `tsplus` without `TS5114` or `TS60001`.
2. WHEN `Derive<Schema<[string, number?]>>()` decodes `["a"]`, `["a", 1]`, or `["a", undefined]`, THEN decoding SHALL succeed.
3. WHEN `Derive<Schema<[string, number?]>>()` decodes `[]` or `["a", "bad"]`, THEN decoding SHALL fail with a `ParseError`.
4. WHEN a consumer requests `Derive<Schema<[string, ...number[]]>>()`, THEN `deriveTuple` SHALL continue to reject the variadic tuple at compile time.

## R6. Literal and reachable `unique symbol` derivation

As a schema consumer, I want literal types and structs with reachable `unique symbol` keys to derive directly using the updated `tsplus` compiler.

### Acceptance criteria

1. WHEN a consumer requests `Derive<Schema<true>>()`, `Derive<Schema<false>>()`, `Derive<Schema<1n>>()`, `Derive<Schema<-1n>>()`, or `Derive<Schema<-42>>()`, THEN `deriveLiteral` SHALL compile under the updated `tsplus` compiler (`9bd7fbe22a`) and round-trip the literal value without adding `@@ implicit` entries for `true` or `false` in `src/Schema/api.ts`.
2. WHEN a consumer requests `Derive<Schema<null>>()`, THEN `Schema.null` SHALL retain `@@ implicit` precedence.
3. WHEN a consumer requests `Derive<Schema<{ [sym]: number }>>()` with a reachable runtime `unique symbol`, THEN `deriveStruct` SHALL compile under the updated `tsplus` compiler and round-trip objects keyed by `sym`.

## R7. Tuple rest-tail loops and `Eq` symmetry

As a schema consumer, I want tuple interpreters and struct equality to handle rest-tail elements and index signatures accurately.

### Acceptance criteria

1. WHEN `Parser`, `Guard`, or `Eq` inspects a tuple with a rest element followed by 1 or more tail elements (including 3 or more tail elements such as `[...string[], number, boolean, string]`), THEN each interpreter SHALL inspect every tail element at index `i + j` without mutating `i` cumulatively.
2. WHEN `Eq` compares tail elements of a tuple with a rest element, THEN it SHALL use `tail[j]` rather than `elements[i]`.
3. WHEN `Eq` compares two structs with index signatures AND one struct has an extra index key that the other lacks (for example `{ a: "a", b: 1 }` vs `{ a: "a", b: 1, [s1]: true }`), THEN `equals(x, y)` and `equals(y, x)` SHALL both return `false`.
4. WHEN `Eq` checks whether an index-signature key is already covered by `requiredEqs` or `optionalEqs`, THEN it SHALL use `Object.prototype.hasOwnProperty.call` so keys matching `Object.prototype` names (such as `"constructor"`, `"toString"`, and `"valueOf"`) are not skipped.
5. WHEN `Eq` compares tuples with omitted optional elements (such as `equals(["a"], ["a"])` where index 1 is an optional struct), THEN the fixed-element loop SHALL stop at `x.length` (`i < elements.length && i < x.length`) instead of passing `undefined` into the element comparator.

## R8. `Show` safety, formatting, and `Gen` accuracy

As a schema consumer, I want `Show` to terminate safely on recursive and refined schemas with accurate formatting, and `Gen` to generate valid values across optional tuples and `object` schemas.

### Acceptance criteria

1. WHEN `Show` formats an `AST.Lazy` node, THEN it SHALL NOT invoke `ast.getAST()` (so recursive `deriveLazy` structs containing `Maybe` or collection fields do not trigger stack overflows).
2. WHEN `Show` formats an index signature whose parameter is an `AST.Refinement` or `AST.Validation`, THEN it SHALL reuse `getParameter` from `src/AST.ts` (deleting the duplicate recursive `getParameterBase` helper) and terminate.
3. WHEN `Show` formats an `AST.Enum`, THEN the output SHALL say `value(s)` and end with `>`.
4. WHEN `Show` formats a non-readonly tuple with a rest element, THEN the output SHALL NOT begin with a leading space.
5. WHEN `Show` initializes its global memo maps, THEN the symbol keys SHALL use `Show` rather than `Guard`.
6. WHEN `Gen` generates values for an `AST.Tuple` with optional elements, THEN it SHALL be able to generate the full tuple length (`max: elements.length`).
7. WHEN `Gen` generates values for `AST.ObjectKeyword`, THEN every generated value SHALL satisfy `isObject`.

## R9. `Schema.struct` `parseOptional` encode safety and shared transform

As a schema consumer and maintainer, I want `Schema.struct` with `parseOptional` to fail cleanly when encoding an object missing a `parseOptional` field, and I want `Schema.struct` and `deriveStruct` to share one `Maybe`-field transform implementation.

### Acceptance criteria

1. WHEN `Schema.struct({ x: Schema.number.parseOptional }).encode({})` runs, THEN it SHALL return a `Left` `ParseError` instead of throwing a `TypeError`.
2. WHEN `Schema.struct` and `deriveStruct` construct `Maybe`-field transforms, THEN both SHALL delegate to a single shared internal helper with `isOptional: false` on the `to` property signatures.
3. WHEN `Schema.struct` constructs `to` property signatures for lazy `parseOptional` fields, THEN it SHALL NOT contain the dead `isLazy()` special-case branch.

## R10. `tsplus` registration annotations and cleanup

As a schema consumer and maintainer, I want `Schema.set`/`Schema.list` registrations to attach under their intended names and want dead code, debug logs, and redundant work removed.

### Acceptance criteria

1. WHEN a consumer uses `Schema.set` or `Schema.setFromArray`, THEN `src/Schema/api/set.ts` SHALL register them as `@@ static fncts.schema.SchemaOps set` and `@@ static fncts.schema.SchemaOps setFromArray` without colliding with `map.ts`.
2. WHEN a consumer uses `schema.list` or `schema.listFromArray`, THEN `src/Schema/api/list.ts` SHALL register them as `@@ getter fncts.schema.Schema list` and `@@ getter fncts.schema.Schema listFromArray`.
3. WHEN `Guard` checks a `TypeLiteral`, THEN it SHALL NOT call `console.log`.
4. WHEN `ASTAnnotation.ts` is compiled, THEN unused `ParserHookTag` and `ParserHook` SHALL NOT exist.
5. WHEN `Eq` traverses `Declaration.typeParameters`, `TypeLiteral.propertySignatures`, and `TypeLiteral.indexSignatures`, THEN it SHALL call `goMemo` rather than `go`, and SHALL map `indexSignatures` directly to `goMemo(is.type)` without computing and discarding `goMemo(is.parameter)`.
6. WHEN `deriveValidation` builds the `Validation` AST node and `Brand` annotation, THEN it SHALL call `Object.values(brands)` once.

## R11. Verification and build prerequisites

As a package maintainer, I want targeted regression tests and a clean package build so that all fixes are verified against the updated `tsplus` compiler.

### Acceptance criteria

1. WHEN the local `tsplus` compiler binary (`fncts/tsplus/built/npm/typescript-linux-x64/lib/tsc`) predates commit `9bd7fbe22a`, THEN it SHALL be rebuilt with `pnpm setup:compiler` before running `@fncts/schema` build and tests.
2. WHEN `test/Schema/Eq.test.ts` is updated for R4.2, THEN it SHALL drop `[n: number]: string` from the derived struct type and keep the remaining string and symbol assertions.
3. WHEN `pnpm build-pack && CI=1 pnpm --filter @fncts/schema test run` runs after implementation, THEN all existing and new tests covering R1–R10 SHALL pass.

## Explicit exclusions

- Adding runtime support for number index signatures in `AST.createRecord`, `Parser/interpreter.ts`, or `Guard.ts`.
- Changing `Check.IsStruct` in `fncts/packages/typelevel/src/Check.ts`.
- Merging the separate collection modules (`hashMap.ts`/`map.ts`, `hashSet.ts`/`set.ts`, `conc.ts`/`list.ts`).
- Adding a new `@@ derive fncts.schema.Schema<index>` rule or template literal key derivation (such as `` Schema<`foo${string}`> ``).

## Confirmed scope decisions

1. Include all 18 findings from the review plus the pre-existing `Refinement` encode bug (`Parser/interpreter.ts:380`).
2. Keep `AST.Validation` (do not replace with chained `AST.Refinement`) so multi-brand `allErrors` reporting stays intact.
3. Exclude number index signatures from `deriveRecord` and `deriveStruct` at the derivation boundary and update `test/Schema/Eq.test.ts` to drop `[n: number]: string`.
4. Support optional tuple elements in `deriveTuple` using `TupleReq`/`TupleOpt` because `tsplus-derivation-fixes` excluded Gaps 4–6.
5. Rely on `tsplus` commit `9bd7fbe22a` for `boolean`/`bigint` literals and reachable `unique symbol` keys instead of adding `Schema.true`/`Schema.false` implicits.
