# Tasks: Schema derivations fixes

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Compiler binary prerequisite

- [x] 1.1 Verify or rebuild the local `tsplus` compiler binary
  - Check whether `fncts/tsplus/built/npm/typescript-linux-x64/lib/tsc` includes commit `9bd7fbe22a`; if it predates `9bd7fbe22a`, run `pnpm setup:compiler` from `fncts/`.
  - _Requirements: R6, R11.1_

## 2. AST and annotation fixes

- [x] 2.1 Recurse into `Declaration.typeParameters` and forward `ASTTag.Validation` in `src/AST.ts` and `src/utils.ts`
  - Update `getFrom` (`src/AST.ts:1546-1573`) and `getTo` (`src/AST.ts:1575-1606`) to map `ast.typeParameters` on `Declaration` when no `Surrogate` annotation exists.
  - Add `case ASTTag.Validation:` to `getFrom`, `getTo` (preserving the `Validation` wrapper around `getTo(ast.from)`), `getCardinality`, `getWeight`, `getPropertySignatures`, `keysOf`, `partial`, and `getLiterals`.
  - Add `Validation` support to `IndexSignature["parameter"]` (`src/AST.ts:840`), `AST.createRecord` (`src/AST.ts:1446`), `AST.getParameter` (`src/AST.ts:1338`), and `getKeysForIndexSignature` (`src/utils.ts:35-50`).
  - _Requirements: R1.6, R1.7, R2.1, R2.2_

- [x] 2.2 Remove unused `ParserHook` annotation in `src/ASTAnnotation.ts`
  - Delete `ParserHookTag` and `ParserHook` (`src/ASTAnnotation.ts:97-102`).
  - _Requirements: R10.4_

## 3. Interpreter fixes

- [x] 3.1 Fix `Validation`, `Refinement` encode, and `Tuple` rest-tail indexing in `src/Parser/interpreter.ts`
  - Replace `i += j;` with `const idx = i + j;` in `ASTTag.Tuple` (`lines 140-161`).
  - Change `goMemo(ast.from, true)` to `goMemo(ast.from, false)` in `ASTTag.Refinement` encode (`line 380`).
  - Update `ASTTag.Validation` (`lines 405-425`) to decode `ast.from` before running `ast.validation` when decoding, and to run `goMemo(ast.from.getTo, false)` -> `ast.validation` -> `goMemo(ast.from, false)` when encoding, preserving `allErrors` `missedBrands` reporting.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R7.1_

- [x] 3.2 Fix `Tuple` loops, index-signature symmetry, `hasOwnProperty`, and `goMemo` in `src/Eq.ts`
  - Replace `go` with `goMemo` at `lines 39, 102`, and map `indexSignatures` (`line 103`) directly to `ast.indexSignatures.map((is) => goMemo(is.type))` without computing and discarding `goMemo(is.parameter)`.
  - Change `line 67` to `for (; i < elements.length && i < x.length; i++)` so omitted optional tuple elements are not passed as `undefined`.
  - Replace `i += j;` and `elements[i]!` with `const idx = i + j;` and `tail[j]!` in `ASTTag.Tuple` (`lines 85-92`).
  - Update `ASTTag.TypeLiteral` index signature equality (`lines 116-135`) to check keys from both `x` and `y` and use `Object.prototype.hasOwnProperty.call` on `requiredEqs`/`optionalEqs` instead of `in`.
  - _Requirements: R7.1, R7.2, R7.3, R7.4, R7.5, R10.5_

- [x] 3.3 Fix `Tuple` tail loop and remove debug log in `src/Guard.ts`
  - Replace `i += j;` with `const idx = i + j;` in `ASTTag.Tuple` (`lines 124-133`).
  - Delete `console.log(ast.propertySignatures);` at `line 154`.
  - _Requirements: R7.1, R10.3_

- [x] 3.4 Fix `Show` recursion, formatting, and memo symbols in `src/Show.ts`
  - Rename global memo map symbols from `Guard` to `Show` (`lines 17-20`).
  - Remove `Maybe.tryCatch(ast.getAST)` in `ASTTag.Lazy` (`lines 88-93`).
  - Fix `ASTTag.Enum` formatting to `value(s)` with closing `>` (`line 101`).
  - Delete duplicate `getParameterBase` (`lines 138-148`) and its 4 unused type imports, and import `getParameter` from `@fncts/schema/AST`.
  - Remove stray leading space on non-readonly tuples in `formatTuple` (`lines 167, 169, 173`).
  - _Requirements: R8.1, R8.2, R8.3, R8.4, R8.5_

- [x] 3.5 Fix `Gen` `ObjectKeyword` and optional tuple length in `src/Gen.ts`
  - Change `ASTTag.ObjectKeyword` (`line 78`) to `Gen.anything().filter(isObject)`.
  - Change optional tuple slice `max` (`line 94`) from `elements.length - 1` to `elements.length`.
  - _Requirements: R8.6, R8.7_

## 4. Schema combinators and derivations

- [x] 4.1 Fix symbol-key decoding and `@@` annotations in `src/Schema/api/*.ts`
  - Update `hashMapFromRecord` (`src/Schema/api/hashMap.ts:28`) and `mapFromRecord` (`src/Schema/api/map.ts:21`) to iterate enumerable own string and symbol keys via `Reflect.ownKeys` + `Object.prototype.propertyIsEnumerable`.
  - Fix `@@ static` annotations in `src/Schema/api/set.ts:5, 14` (`set`, `setFromArray`).
  - Fix `@@ getter` annotations in `src/Schema/api/list.ts:6, 16` (`fncts.schema.Schema`).
  - _Requirements: R3.1, R3.2, R10.1, R10.2_

- [x] 4.2 Extract shared `Maybe`-field transform helper in `src/Schema/api.ts`
  - Add `@internal` helper `makeMaybeFieldsStruct` setting `isOptional: false` on `to` property signatures.
  - Refactor `Schema.struct` (`lines 246-328`) to use `makeMaybeFieldsStruct` and remove the dead `isLazy()` branch (`lines 287-293`).
  - _Requirements: R9.1, R9.2, R9.3_

- [x] 4.3 Update derivations in `src/Schema/derivations.ts`
  - Bind `Vector.from(Object.values(brands))` once in `deriveValidation` (`lines 21-25`).
  - Add `-?` to `MaybeKeys<A>` (`line 38`) and `IndexSignatures<A>` (`lines 40-44`).
  - Add `Check.Not<Check.Extends<number, keyof A>>` to `deriveStruct` (`line 50`) and delegate its `maybeFields` transform to `makeMaybeFieldsStruct`.
  - Constrain `infer X extends string | symbol` in `deriveRecord` (`line 211`).
  - Update `deriveTuple` (`lines 161-165`) to use `TupleReq<A>` and `TupleOpt<A>`, wrapping optional elements with `Schema.union(Schema.undefined, s)` and `isOptional: true`.
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R5.1, R5.2, R5.3, R5.4, R9.2, R10.6_

## 5. Tests and validation

- [x] 5.1 Update `test/Schema/Eq.test.ts` and add regression tests for R1–R10
  - Remove `[n: number]: string` from `test/Schema/Eq.test.ts:7` and add symmetric `Eq` coverage for extra index keys.
  - Add focused tests in `test/Schema/derivations.test.ts` (and/or existing feature test files) covering:
    - `deriveValidation` (`NonZero`, `NonEmpty`, multi-brand `allErrors`, branded transform), `Refinement` encode, `Derive<Schema<Record<NonEmptyString, number>>>()` for branded record keys, and `AST.ts` `Validation` forwarding (`Schema.keyof`, `pick`/`omit`/`partial`, and discriminated-union decode on a branded struct) (R1).
    - Nested transforms: `Conc<Conc<string>>`, `Maybe<Maybe<string>>`, `List<List<string>>`, `{ a: Maybe<Conc<string>> }` (R2).
    - `Map<symbol, number>` and `HashMap<symbol, number>` symbol-key round-trip (R3).
    - Optional struct fields (`{ a: string; b?: number }`, `{ a: string; b?: number; [x: symbol]: boolean }`) and `@ts-expect-error` compile checks for `Record<number, string>` and `{ a: string; [n: number]: string }` (R4).
    - Optional tuples `[string, number?]` (R5).
    - Literals `true`, `false`, `1n`, `-1n`, `-42`, `null`, and reachable `{ [sym]: number }` (R6).
    - Tuple rest + 3 tail elements in `Parser`, `Guard`, `Eq`; `Eq` on `Record<string, number>` with `"constructor"` key; `Eq` on optional tuple with omitted struct element (R7).
    - `Show` on recursive `deriveLazy` + `Maybe` struct, `Refinement` index parameter, enum/tuple formatting; `Gen` on `ObjectKeyword` and optional tuples (R8).
    - `Schema.struct({ x: Schema.number.parseOptional }).encode({})` returning `Left` `ParseError` (R9).
    - `Schema.set`, `Schema.setFromArray`, `schema.list`, `schema.listFromArray` resolution (R10).
  - _Requirements: R1–R10, R11.2_

- [x] 5.2 Run full build, tests, and lint for `@fncts/schema`
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/schema test run` from `fncts/`.
  - Run `pnpm --filter @fncts/schema lint` and fix any lint or barrel-file issues.
  - _Requirements: R11.3_
