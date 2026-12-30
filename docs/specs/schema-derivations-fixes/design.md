# Design: Schema derivations fixes

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).
Source: [Schema derivations fixes design](../../designs/25-12-2026.schema-derivations-fixes.md).
Compiler prerequisite: [tsplus derivation fixes](../../../tsplus/docs/tsplus/specs/tsplus-derivation-fixes/design.md) (commit `9bd7fbe22a`).

## Overview

This design implements requirements R1–R11 in `fncts/packages/schema` with minimal, localized changes across the AST layer, the four interpreters (`Parser`, `Eq`, `Guard`, `Gen`, `Show`), the `Schema` combinators (`Schema/api.ts`, `Schema/api/*.ts`), and the `@@ derive` rules (`Schema/derivations.ts`). It builds on the landed `tsplus` compiler updates in commit `9bd7fbe22a` (native `boolean`/`bigint`/`null` literal synthesis and reachable `unique symbol` property key synthesis) and keeps `@fncts/typelevel` (`Check.IsStruct`) and all other workspace packages unchanged.

## Architecture

`@fncts/schema` separates schema construction from interpretation through an immutable AST:

```
  Derive<Schema<T>>() ──(tsplus)──▶ Schema/derivations.ts + Schema/api/*.ts
                                              │
                                              ▼
                                      Schema<A> (AST)
                                              │
          ┌───────────────┬───────────┬───────┴───────┬──────────┐
          ▼               ▼           ▼               ▼          ▼
  Parser/interpreter     Guard        Eq             Gen        Show
```

All bugs addressed by this design sit at three boundaries:

1. **AST structural transformations (`src/AST.ts`):** `getFrom`, `getTo`, and helper traversals (`getCardinality`, `getWeight`, `getPropertySignatures`, `keysOf`, `partial`, `getLiterals`) must handle `ASTTag.Validation` and recurse into `Declaration.typeParameters`.
2. **Interpreter semantics (`Parser/interpreter.ts`, `Eq.ts`, `Guard.ts`, `Gen.ts`, `Show.ts`):** `Validation` and `Refinement` parsing, tuple rest-tail indexing, symmetric index-signature `Eq`, lazy/refined `Show`, and `Gen` bounds.
3. **Derivation and combinator construction (`Schema/derivations.ts`, `Schema/api.ts`, `Schema/api/*.ts`):** shared `Maybe`-field transform construction, `-?` on `MaybeKeys`/`IndexSignatures`, `TupleReq`/`TupleOpt` for optional tuples, number-index exclusion, enumerable symbol-key record decoding, and `@@` registration fixes.

## Components and Interfaces

### 1. AST layer (`src/AST.ts`, `src/ASTAnnotation.ts`, `src/utils.ts`)

- **`getFrom` (`src/AST.ts:1546-1573`) and `getTo` (`src/AST.ts:1575-1606`):**
  - In `case ASTTag.Declaration:`, when `ast.annotations.get(ASTAnnotation.Surrogate)` is `Nothing()`, return `AST.createDeclaration(ast.typeParameters.map(getFrom), ast.decode, ast.encode, ast.annotations)` (and `getTo` in `getTo`).
  - Add `case ASTTag.Validation:` returning `getFrom(ast.from)` in `getFrom` and `AST.createValidation(getTo(ast.from), ast.validation, ast.annotations)` in `getTo` (matching `Refinement`, so `decodeMaybe`, `asserts`, and `createTransform` keep validating branded values on the `to` side).
- **Index-signature parameter support for `Validation`:**
  - Extend `IndexSignature["parameter"]` (`src/AST.ts:840`) to include `Validation`.
  - In `AST.createRecord` (`src/AST.ts:1446`), handle `case ASTTag.Validation:` alongside `ASTTag.Refinement`.
  - In `AST.getParameter` (`src/AST.ts:1338`), unwrap both `Refinement` and `Validation` via `.from`.
  - In `getKeysForIndexSignature` (`src/utils.ts:35-50`), add `case ASTTag.Validation:` forwarding to `parameter.from`.
- **Other `AST.ts` helpers:** Add `case ASTTag.Validation:` forwarding to `ast.from` in:
  - `getCardinality` (`src/AST.ts:1169`) -> `return getCardinality(ast.from);`
  - `getWeight` (`src/AST.ts:1215`) -> `const [x, y, z] = getWeight(ast.from); return [x + 1, y, z];` (matching `Refinement`)
  - `getPropertySignatures` (`src/AST.ts:1346`) -> `return getPropertySignatures(self.from);`
  - `keysOf` (`src/AST.ts:1388`) -> `return keysOf(ast.from);`
  - `partial` (`src/AST.ts:1513`) -> `return partial(self.from);`
  - `getLiterals` (`src/AST.ts:1619`) -> `return getLiterals(ast.from, isDecoding);`
- **`src/ASTAnnotation.ts:97-102`:** Delete unused `ParserHookTag` and `ParserHook`.

### 2. Parser interpreter (`src/Parser/interpreter.ts`)

- **`ASTTag.Tuple` tail loop (`lines 140-161`):** Replace `i += j;` with `const idx = i + j;` and use `idx` for `input.length < idx + 1`, `ParseError.IndexError(idx, ...)`, and `input[idx]`.
- **`ASTTag.Refinement` encode (`lines 379-386`):** Change `const from = goMemo(ast.from, true);` to `const from = goMemo(ast.from, false);` so encode validates the decoded value against `ast.decode` and then encodes `ast.from`.
- **`ASTTag.Validation` (`lines 405-425`):**
  - Extract a small local helper `validateAll(u, options)` that iterates `ast.validation`, collects `missedBrands` when `options?.allErrors` is true, or fails fast with `ParseError.TypeError(AST.createValidation(ast.from, missedBrands, ast.annotations), u)`.
  - When `isDecoding` is true: run `goMemo(ast.from, true)(input, options)` first, then `.flatMap((a) => validateAll(a, options))`.
  - When `isDecoding` is false: run `goMemo(ast.from.getTo, false)(input, options)`, then `.flatMap((a) => validateAll(a, options))`, then `.flatMap((a) => goMemo(ast.from, false)(a, options))`.

### 3. `Eq`, `Guard`, `Gen`, and `Show` interpreters

- **`src/Eq.ts`:**
  - `lines 39, 102`: Replace `go(...)` with `goMemo(...)` for `Declaration.typeParameters` and `TypeLiteral.propertySignatures`.
  - `lines 103, 117`: Map `indexSignatures` directly to `ast.indexSignatures.map((is) => goMemo(is.type))` instead of building and discarding `[go(is.parameter), go(is.type)]`.
  - `line 67` (`ASTTag.Tuple` fixed-element loop): Change `for (; i < elements.length; i++)` to `for (; i < elements.length && i < x.length; i++)` so omitted optional elements are not passed as `undefined` to element comparators.
  - `lines 85-92` (`ASTTag.Tuple` tail loop): Replace `i += j;` and `elements[i]!` with `const idx = i + j;` and `const eq = tail[j]!;`, reading `x[idx]` and `y[idx]`.
  - `lines 116-135` (`ASTTag.TypeLiteral` index signatures): Use `Object.prototype.hasOwnProperty.call(requiredEqs, key) || Object.prototype.hasOwnProperty.call(optionalEqs, key)` (not `in`, which matches `Object.prototype` keys like `"constructor"`). Check both directions: every index key in `x` not in named properties must exist in `y` and satisfy `type.equals(y[key])(x[key])`, and no extra index key may exist in `y` that is absent from `x`.
- **`src/Guard.ts`:**
  - `lines 124-133` (`ASTTag.Tuple` tail loop): Replace `i += j;` with `const idx = i + j;`, reading `input.length < idx + 1` and `input[idx]`.
  - `line 154`: Delete `console.log(ast.propertySignatures);`.
- **`src/Gen.ts`:**
  - `line 78` (`ASTTag.ObjectKeyword`): Return `Gen.anything().filter(isObject)` (importing `isObject` from `@fncts/base/util/predicates` if not globally in scope).
  - `line 94` (`ASTTag.Tuple` optional slice): Change `max: elements.length - 1` to `max: elements.length`.
- **`src/Show.ts`:**
  - `lines 17-20`: Rename global symbols from `fncts.schema.Guard.showMemoMap` / `showMemoMapVerbose` to `fncts.schema.Show.showMemoMap` / `showMemoMapVerbose`.
  - `lines 88-93` (`ASTTag.Lazy`): Remove `.orElse(Maybe.tryCatch(ast.getAST).flatMap(...))` and return `ast.getFormattedExpected(verbose).getOrElse("<lazy schema>")`.
  - `line 101` (`ASTTag.Enum`): Fix to `` `<enum ${ast.enums.length} value(s): ${ast.enums.map(([_, value]) => JSON.stringify(value)).join(" | ")}>` ``.
  - `lines 138-148`: Delete duplicate `getParameterBase` (and its 4 unused type imports) and import `getParameter` from `@fncts/schema/AST` (which handles both `Refinement` and `Validation`).
  - `lines 167, 169, 173` (`formatTuple`): Change `${ast.isReadonly ? "readonly " : " "}` to `${ast.isReadonly ? "readonly " : ""}`.

### 4. Shared `Maybe`-field transform and `Schema/api.ts`

Extract a shared helper in `src/Schema/api.ts` (kept in `api.ts` rather than `src/utils.ts` to avoid a circular dependency caught by `pnpm circular`, and marked `@internal` in JSDoc since `src/Schema.ts` re-exports `*` from `./Schema/api.js`):

```ts
export function makeMaybeFieldsStruct(
  baseProperties: Vector<PropertySignature>,
  maybeFields: ReadonlyArray<readonly [PropertyKey, Schema<any>]>,
  indexSignatures: Vector<IndexSignature>,
): Schema<any>
```

- When `maybeFields.length === 0`, return `Schema.fromAST(AST.createTypeLiteral(baseProperties, indexSignatures))`.
- Otherwise build:
  - `from`: `baseProperties` concatenated with optional property signatures `(key, AST.createUnion(Vector(AST.undefinedKeyword, AST.createLiteral(null), field.ast)), true, true)` and `indexSignatures`.
  - `to`: `baseProperties` concatenated with **required** (`isOptional: false`) property signatures `(key, Schema.maybe(field).ast, false, true)` and `indexSignatures`.
  - `from.transform(to, decodeFn, encodeFn)` where `decodeFn` sets `output[key] = Maybe.fromNullable(input[key])` and `encodeFn` deletes `output[key]` when `value.isNothing()` else sets `output[key] = value.value`.
- In `Schema.struct` (`src/Schema/api.ts:246-328`): partition `ownKeys(fields)` into regular `baseProperties` and `maybeFields` (`isParseOptional(fields[key]!)`), remove the dead `isLazy()` branch, and call `makeMaybeFieldsStruct(baseProperties, maybeFields, Vector.empty())`.
- In `deriveStruct` (`src/Schema/derivations.ts:79-154`): build `propertySignatures` (required + optional) and `indexSignatures` (`Vector.from(...)`), map `maybeFieldsKeys` to `[key, maybeFields[key]!]`, and call `makeMaybeFieldsStruct(propertySignatures, maybeEntries, indexSignatures)`. This removes the intermediate `Schema` allocation and the duplicate ~55-line transform block.

### 5. Derivations (`src/Schema/derivations.ts`)

- **`deriveValidation` (`lines 10-27`):** Bind `const validations = Vector.from(Object.values(brands));` once and pass it to both `AST.createValidation` and `.annotate(ASTAnnotation.Brand, validations)`.
- **`MaybeKeys<A>` (`line 38`) and `IndexSignatures<A>` (`lines 40-44`):** Add `-?` to both homomorphic mapped types:
  ```ts
  type MaybeKeys<A> = { [K in keyof A]-?: A[K] extends Maybe<any> ? K : never }[keyof A];

  type IndexSignatures<A extends Record<PropertyKey, any>> = Union.ListOf<
    {
      [K in keyof A]-?: Check<Check.IsLiteral<K>> extends Check.True ? never : { key: Schema<K>; value: Schema<A[K]> };
    }[keyof A]
  >;
  ```
- **`deriveStruct` (`line 50`):** Narrow condition to `Check<Check.IsStruct<A> & Check.Not<Check.Extends<number, keyof A>>> extends Check.True`.
- **`deriveRecord` (`lines 210-216`):** Constrain `X` to `string | symbol`:
  ```ts
  export function deriveRecord<A extends Record<string | symbol, any>>(
    ...[keySchema, valueSchema]: [A] extends [Record<infer X extends string | symbol, infer Y>]
      ? Check<Check.Not<Check.IsUnion<A>> & Check.IsEqual<A, Record<X, Y>>> extends Check.True
        ? [keySchema: Schema<X>, valueSchema: Schema<Y>]
        : never
      : never
  ): Schema<A>
  ```
- **`deriveTuple` (`lines 161-165`):** Replace single `components` parameter with `tsplus`-verified `TupleReq<A>` and `TupleOpt<A>`:
  ```ts
  type TupleReq<A extends ReadonlyArray<any>> =
    A extends readonly [infer H, ...infer T] ? [Schema<H>, ...TupleReq<T>] : [];

  type TupleOpt<A extends ReadonlyArray<any>> =
    A extends readonly [any, ...infer T] ? TupleOpt<T> : TupleReq<Required<A>>;

  /**
   * @@ derive fncts.schema.Schema<_> 10
   */
  export function deriveTuple<A extends ReadonlyArray<any>>(
    ...[required, optional]: Check<Check.IsTuple<A>> extends Check.True
      ? [required: TupleReq<A>, optional: TupleOpt<A>]
      : never
  ): Schema<A> {
    const elements = Vector.from(required.map((s) => AST.createElement(s.ast, false))).concat(
      Vector.from(optional.map((s) => AST.createElement(Schema.union(Schema.undefined, s).ast, true))),
    );
    return Schema.fromAST(AST.createTuple(elements, Nothing(), true));
  }
  ```

### 6. Collection API modules (`src/Schema/api/*.ts`)

- **`src/Schema/api/hashMap.ts:28` & `src/Schema/api/map.ts:21`:** Replace `Object.entries(input)` with enumerable own-key iteration covering both strings and symbols:
  ```ts
  for (const k of Reflect.ownKeys(input)) {
    if (Object.prototype.propertyIsEnumerable.call(input, k)) {
      out.set(k as K, input[k as K]);
    }
  }
  ```
- **`src/Schema/api/set.ts:5, 14`:** Fix `@@ static fncts.schema.SchemaOps map` -> `set`, and `mapFromRecord` -> `setFromArray`.
- **`src/Schema/api/list.ts:6, 16`:** Fix `@@ getter fncts.Schema.Schema list` -> `fncts.schema.Schema list`, and `fncts.Schema.Schema listFromArray` -> `fncts.schema.Schema listFromArray`.

## Data Models

- `AST.Validation` stays in `ASTTag` and keeps `from`, `validation`, and `annotations`. `getTo` preserves the `Validation` wrapper on the transformed `from` (`AST.createValidation(getTo(ast.from), ast.validation, ast.annotations)`) while `getFrom` strips it to `getFrom(ast.from)`, matching `AST.Refinement`.
- `AST.Declaration` keeps `typeParameters`, `decode`, `encode`, and `annotations`; `getFrom` and `getTo` return a new `Declaration` with transformed `typeParameters` when no `Surrogate` annotation exists.
- `AST.Tuple` elements produced by `deriveTuple` now set `isOptional: false` for the required prefix and `isOptional: true` (with `Schema.union(Schema.undefined, s).ast`) for the optional suffix.

## Error Handling

- **`Validation` decode:** Failures in `ast.from` return immediately as the underlying `ParseError` without running `validation.validate` on unvalidated input. Failures in `ast.validation` return `ParseError.TypeError(AST.createValidation(ast.from, missedBrands, ast.annotations), a)` with either the first missed brand (`allErrors` falsy) or all missed brands (`allErrors: true`).
- **`Validation` and `Refinement` encode:** Failures in `getTo` or predicate/validation checks return `ParseResult.fail(...)` before encoding `ast.from`; failures in `goMemo(ast.from, false)` propagate normally.
- **`Schema.struct` with `parseOptional` encode:** Missing a `parseOptional` field on `.encode({})` now fails in the `to` `TypeLiteral` parser with `KeyError(..., MissingError)` instead of throwing `TypeError` on `undefined.isNothing()`.
- **Number index signatures:** `Derive<Schema<Record<number, V>>>()` and `Derive<Schema<{ a: T; [n: number]: V }>>()` fail at compile time with `TS60001` instead of crashing `AST.createRecord` or silently rejecting all numeric keys at runtime.

## Decision Documentation

### Decision 1: Keep `AST.Validation` instead of replacing with chained `AST.Refinement`
**Context:** `ASTTag.Validation` was broken in `Parser/interpreter.ts` and omitted in `AST.ts` helpers.
**Options Considered:**
1. Keep `AST.Validation` and fix `Parser/interpreter.ts` + `AST.ts` — Pros: preserves multi-brand `allErrors` reporting (`missedBrands`) / Cons: keeps one extra AST tag.
2. Replace `deriveValidation` with chained `AST.Refinement` — Pros: deletes `AST.Validation` across interpreters / Cons: only reports the first failing brand per node.
**Decision:** Option 1.
**Rationale:** User confirmed preserving multi-brand `allErrors` reporting is preferred.

### Decision 2: Exclude `number` index signatures at the derivation boundary
**Context:** `AST.createRecord` throws on `AST.numberKeyword`, and `Parser`/`Guard` reject numeric string keys against `isNumber`.
**Options Considered:**
1. Add runtime numeric-key parsing to `AST.createRecord`, `Parser`, and `Guard` — Pros: supports `Record<number, V>` / Cons: adds JS key-coercion ambiguity and larger runtime surface.
2. Exclude `number` index signatures in `deriveRecord` (`infer X extends string | symbol`) and `deriveStruct` (`Check.Not<Check.Extends<number, keyof A>>`) while leaving `Check.IsStruct` unchanged — Pros: prevents runtime crashes without affecting `@fncts/base` / Cons: requires updating `test/Schema/Eq.test.ts:7`.
**Decision:** Option 2.
**Rationale:** User selected narrowing types over runtime numeric-key support and updating `Eq.test.ts` to drop `[n: number]: string`.

### Decision 3: Support optional tuple elements with `TupleReq`/`TupleOpt`
**Context:** `tsplus` rejects mapped optional tuples (`TS60001`), rejects recursive optional-element matching (`TS5114`), and collapses mapped types over computed tuple aliases.
**Options Considered:**
1. Exclude optional tuples from `Check.IsTuple` — Pros: smallest change / Cons: `[string, number?]` cannot be derived.
2. Split into `TupleReq<A>` and `TupleOpt<A>` using `Required<A>` — Pros: compiles with zero errors under `tsplus` and supports all optional tuple shapes / Cons: wraps optional elements in `Schema.union(Schema.undefined, s)` to preserve `undefined` under `strict: true`.
**Decision:** Option 2.
**Rationale:** User selected supporting optional tuple elements, and `TupleReq`/`TupleOpt` was verified directly against the local `tsplus` Go compiler.

### Decision 4: Rely on `tsplus` commit `9bd7fbe22a` for `boolean`/`bigint` literals and `unique symbol` keys
**Context:** Prior to `9bd7fbe22a`, `tsplus` could not synthesize `true`/`false`/`1n` or `unique symbol` property keys.
**Options Considered:**
1. Add `@@ implicit` entries for `Schema.true`/`Schema.false` in `src/Schema/api.ts` — Pros: works on older compiler binaries / Cons: redundant now that `9bd7fbe22a` landed and still does not cover `bigint` literals.
2. Rely directly on `9bd7fbe22a` and rebuild the local `tsplus` binary if stale — Pros: zero extra implicits, covers `true`, `false`, `1n`, `-1n`, `-42`, and reachable `unique symbol` keys / Cons: requires rebuilding the packaged compiler binary before testing.
**Decision:** Option 2.
**Rationale:** User landed `9bd7fbe22a` specifically to close these compiler gaps before this work.

## Testing Strategy

1. **Compiler prerequisite:** If `fncts/tsplus/built/npm/typescript-linux-x64/lib/tsc` predates `9bd7fbe22a`, run `pnpm setup:compiler` from `fncts/`.
2. **Existing tests:** Update `fncts/packages/schema/test/Schema/Eq.test.ts` to drop `[n: number]: string` from line 7 and keep string/symbol assertions.
3. **New focused tests** (in `fncts/packages/schema/test/Schema/derivations.test.ts` and/or the matching feature test files):
   - R1: `deriveValidation` (`NonZero` rejects `"abc"`, `NonEmpty` fails on `null` without throwing, multi-brand `allErrors: true`, branded transform decode/encode), `Refinement` encode on a transform, `Derive<Schema<Record<NonEmptyString, number>>>()` for branded record keys, and `AST.ts` `Validation` forwarding (`Schema.keyof`, `pick`/`omit`/`partial`, and discriminated-union decode on a branded struct).
   - R2: Nested transforms (`Conc<Conc<string>>`, `Maybe<Maybe<string>>`, `List<List<string>>`, `{ a: Maybe<Conc<string>> }`) round-trip decode/encode.
   - R3: `Map<symbol, number>` and `HashMap<symbol, number>` symbol key round-trip.
   - R4: Optional struct fields (`{ a: string; b?: number }`, `{ a: string; b?: number; [x: symbol]: boolean }`) and `@ts-expect-error` compile checks for `Record<number, string>` and `{ a: string; [n: number]: string }`.
   - R5: Optional tuples (`[string, number?]` accepts `["a"]`, `["a", 1]`, `["a", undefined]`; rejects `[]`, `["a", "bad"]`).
   - R6: `true`, `false`, `1n`, `-1n`, `-42`, `null`, and `{ [sym]: number }` with a reachable `const sym = Symbol()`.
   - R7: Tuple with rest + 3 tail elements across `Parser`, `Guard`, and `Eq`; symmetric `Eq` on structs with extra index keys; `Eq` on `Record<string, number>` with `"constructor"` key (`{ constructor: 1 }` vs `{ constructor: 2 }`); `Eq` on optional tuple with omitted struct element (`equals(["a"], ["a"])`).
   - R8: `Show` on recursive `deriveLazy` + `Maybe` struct, `Refinement` index parameter, enum formatting, non-readonly rest tuple formatting; `Gen` on `ObjectKeyword` and optional tuples.
   - R9: `Schema.struct({ x: Schema.number.parseOptional }).encode({})` returns `Left` `ParseError`.
   - R10: `Schema.set`, `Schema.setFromArray`, `schema.list`, `schema.listFromArray` resolve through `tsplus` without colliding with `Schema.map`.
4. **Validation commands (from `fncts/AGENTS.md`):**
   - `pnpm build-pack && CI=1 pnpm --filter @fncts/schema test run`
   - `pnpm --filter @fncts/schema lint`
