# Design: Refactor `@@ pipeable` to `@@ fluent`

## Overview

Convert all ~1,500+ pipeable extension declarations across ~245 files in `packages/` from curried `@@ pipeable` / `@@ pipeable-operator` / `@@ pipeable-index` definitions to receiver-first `@@ fluent` / `@@ operator` / `@@ index` definitions.

The refactor uses a temporary TypeScript Compiler API (`typescript`) AST transformation script to perform deterministic, surgical source-text edits on standard declarations (covering ~98.5% of all declarations), reports every non-standard declaration for targeted handling, preserves curried `@@ static` wrappers where needed, migrates direct curried call sites, and validates the full monorepo via `pnpm build` and `pnpm build-pack && CI=1 pnpm test run`.

## Codebase Inventory (Baseline)

An AST scan of `packages/` establishes the exact scope:

| Category | Count | Notes |
|---|---:|---|
| Files with pipeable tags | 245 | All tags are on top-level statements |
| `@@ pipeable` declarations | 1,500 | 1,614 `@@ pipeable` tags (some multi-tagged, e.g., `ReadonlyArray` + `Array`, `Ref` + `Ref.Synchronized`) |
| `@@ pipeable-operator` co-located | 35 | Plus 1 typo `@@ opipeable-operator` (`packages/io/src/STM/api.ts:701`) |
| `@@ pipeable-operator` standalone | 9 | `packages/test/src/data/ExecutionResult.ts` (2), `packages/base/src/data/Duration/api.ts` (7, 4 of which already carry `@@ fluent`) |
| `@@ pipeable-index` | 2 | `Vector/api.ts:1441`, `Conc/api.ts:1127` |
| Standard single `FunctionDeclaration` (`return (...) => { ... }` or `=> expr`) | 1,401 | 1,351 block-bodied + 50 expression-bodied |
| Overloaded `FunctionDeclaration` groups | 78 | All have `FunctionTypeNode` return types with 1 inner parameter, 0 param/type-param collisions |
| Multi-statement outer bodies | 5 | `IncomingMessage/api.ts` (3), `Vector/api.ts:345`, `Observable/api.ts:2610` (overload impl) |
| `return <CallExpression>` bodies | 3 | `ReadonlyArray/api.ts:780 group`, `HashSet/api.ts:282 filterMap`, `HashSet/api.ts:337 partitionMap` |
| `export const` (`VariableStatement`) declarations | 14 | `Router/api.ts` (7), `DatumEither/api.ts` (7) |
| Co-tagged `@@ static` + `@@ pipeable` | 22 | See [Co-occurring `@@ static` Strategy](#co-occurring--static-strategy) |
| Pre-existing `@@ operator` + `@@ pipeable` | 1 | `packages/base/src/data/Guard/api.ts:24 refine` (operator tag already `@@ operator`, function was curried) |

## Architecture

```mermaid
flowchart TD
    A["1. Discover target files\n(packages/**/*.ts with pipeable tags)"] --> B["2. Parse with TypeScript Compiler API\n(ts.createSourceFile)"]
    B --> C{"Classify top-level statement"}
    C -->|"Standard FunctionDeclaration\n(single or overload group)"| D["Compute surgical text edits\n(JSDoc tags + signature + body)"]
    C -->|"Multi-statement outer body\nending in return (self) => ..."| D
    C -->|"Non-standard\n(export const, return CallExpr, co-tagged @@ static)"| E["Log to manual-review report\n(do not silently skip)"]
    D --> F["Apply non-overlapping edits\nbottom-to-top per file"]
    F --> G["3. Handle flagged non-standard\n& co-tagged @@ static declarations"]
    E --> G
    G --> H["4. Run pnpm build to discover\nremaining direct curried call sites"]
    H --> I["5. Migrate call sites &\nformat/lint/test"]
    I --> J["6. Remove temporary AST script"]
```

## Components and Interfaces

### 1. Temporary AST Transform Script

- **Location**: Temporary script outside committed `packages/` (e.g., `/tmp/pipeable-to-fluent.mjs` or `.scratch/` deleted before final commit).
- **Dependencies**: Node.js built-ins (`fs`, `path`) + workspace `typescript` package (`import ts from "typescript"`). Zero new dependencies.
- **CLI flags**:
  - `--dry-run` (default): prints summary counts, per-file edit counts, and the full list of flagged declarations without modifying files.
  - `--write`: applies edits to disk and prints the same report.
  - `--filter <path-substring>`: restricts execution to matching files (useful for incremental package-by-package verification).

### 2. Text-Edit Strategy (Surgical Range Replacements)

### Decision: Surgical source-text edits vs. `ts.createPrinter()`
**Context:** TypeScript's `ts.createPrinter()` strips blank lines, reformats JSDoc comments, alters quote styles, and can drop inline parameter JSDoc comments such as `/** @@ auto */`.
**Options Considered:**
1. `ts.createPrinter()` full-file reprint — Pros: AST-node construction is concise / Cons: Massive formatting churn, high risk of losing `/** @@ auto */` or `// @ts-expect-error` comments.
2. Surgical text replacements (`{ start, end, text }[]` applied in reverse offset order) — Pros: Preserves 100% of untouched code, comments, imports, and formatting; preserves exact raw parameter text including `/** @@ auto */` / Cons: Must carefully handle trivia/offsets.
**Decision:** Surgical text replacements applied bottom-to-top, followed by `pnpm format` (Prettier) on modified files.
**Rationale:** Minimizes diff noise and guarantees inline `/** @@ auto */` annotations and JSDoc comments survive intact.

### 3. Transformation Rules

#### 3.1 JSDoc Annotation Rewriting
Within the leading trivia of a target declaration (the first overload signature for overload groups, or the statement itself):
- Replace `@@ pipeable ` (not followed by `-`) with `@@ fluent `, preserving `<tag> <name> [priority]`.
- Replace `@@ pipeable-operator ` and `@@ opipeable-operator ` with `@@ operator `, preserving `<tag> <symbol> [priority]`.
- Replace `@@ pipeable-index ` with `@@ index `, preserving `<tag>`.
- Leave all other JSDoc prose and annotations (`@@ static`, `@@ tailRec`, etc.) intact.

#### 3.2 Type Parameter Merging
Given outer type parameters `O = [o_1, ..., o_m]` and inner type parameters `I = [i_1, ..., i_n]`:
- Partition into non-defaulted and defaulted type parameters while keeping inner (receiver) type parameters first:
  ```
  merged = [...I_noDefault, ...O_noDefault, ...I_withDefault, ...O_withDefault]
  ```
- **Why inner-first?**
  1. Prevents TS2706 ("Required type parameter may not follow optional type parameter") on all 5 declarations where an outer type parameter has a default and an inner type parameter does not (`FiberSet.runtime`, `Ref.Synchronized.dimapIO`, `Observable.unique`, `Environment.add`, `Observable.timeout`).
  2. TypeScript allows forward references in constraints (`<A extends A1, A1>`), so the 10 declarations where an inner constraint references an outer type parameter (`Sink.splitWhere`, `Stream.aggregateAsync*`, `Refinement.contramap/or`, etc.) remain 100% valid.
  3. Places the receiver's type parameters (`R, E, A`) before extra parameters, matching existing `@@ fluent` conventions.
- Use exact source slices for each `TypeParameterDeclaration` (`text.slice(tp.getStart(sf), tp.getEnd())`) to preserve constraints, variance modifiers, and defaults verbatim.

#### 3.3 Parameter List Merging
Given outer parameters `outerParams` and the single inner parameter `selfParam`:
- Build the new parameter list as `[selfParamText, ...outerParamTexts]`.
- Slice each outer parameter using its full leading comment range *after* the previous token (specifically, from the start of any inline JSDoc like `/** @@ auto */` on that parameter to `param.getEnd()`) so `/** @@ auto */ E: Eq<A>` is preserved verbatim.
- Because `__tsplusTrace?: string` is always the final outer parameter (511 occurrences, 0 on inner), prepending `selfParam` automatically keeps `__tsplusTrace?: string` as the final parameter.
- Because rest parameters (`...args`), optional parameters (`x?: T`), and default initializers (`x = def`) are on outer parameters, prepending the required `selfParam` keeps all of them valid in TypeScript.

#### 3.4 Return Type and Body Flattening
For a single `FunctionDeclaration` (or the implementation of an overload group):
- **Case A — Single `return <ArrowFunction | FunctionExpression>`**:
  - Extract `innerFn = returnStmt.expression`.
  - Return type annotation: use `innerFn.type` if present (sliced verbatim, including type predicates `self is ...` and assertion predicates `asserts u is A`). Omit if `innerFn.type` is absent.
  - Body:
    - If `ts.isBlock(innerFn.body)`: reuse the exact inner block text `text.slice(innerFn.body.getStart(sf), innerFn.body.getEnd())`. Preserve ordinary (non-suppression) comments inside the outer block before `return`. Do **not** blindly copy TypeScript error-suppression directives (`@ts-expect-error`, `@ts-ignore`) into the flattened body; flag any declaration containing an outer-body suppression directive for explicit review (e.g., `Guard.is` and `Guard.assert`, whose `@ts-expect-error` directives become obsolete once uncurried and must be removed).
    - If expression body: emit `{ return <exprText>; }` (wrapping if needed).
- **Case B — Multi-statement outer body ending in `return <ArrowFunction | FunctionExpression>`**:
  - Extract leading statements `outerStmts[0 .. n-2]` and `innerFn = outerStmts[n-1].expression`.
  - Combine into `{ <leadingStmtsText>\n<innerBodyStmtsText> }` (or `return <innerExprText>;` if expression body).
  - Flag in report for quick verification (only 5 occurrences exist).
- **Case C — Overload signatures (`!stmt.body`)**:
  - Verify `stmt.type` is a `ts.FunctionTypeNode` with 1 parameter (`selfParam`).
  - Merge type parameters from `stmt.typeParameters` and `stmt.type.typeParameters` using Rule 3.2.
  - Merge parameters `[selfParam, ...stmt.parameters]` using Rule 3.3.
  - Replace return type with `text.slice(stmt.type.type.getStart(sf), stmt.type.type.getEnd())` (preserving `self is ...` type predicates).

#### 3.5 Declarations Flagged for Targeted Handling (Non-Standard)
The script skips rewriting (and logs) any declaration matching:
1. `VariableStatement` (`export const ...`): 14 declarations (`Router/api.ts` x7, `DatumEither/api.ts` x7).
2. `FunctionDeclaration` whose return expression is not an arrow/function expression: 3 declarations (`ReadonlyArray/api.ts:780 group`, `HashSet/api.ts:282 filterMap`, `HashSet/api.ts:337 partitionMap`).
3. Any declaration with a co-occurring `@@ static` tag: flagged so R3 is explicitly verified.
4. Any declaration where `innerParams.length !== 1`, or where outer/inner parameter or type parameter names collide (safety guard; baseline count is 0).

## Co-occurring `@@ static` Strategy (R3)

The 22 declarations carrying both `@@ pipeable` and `@@ static` fall into two clear groups:

### Group A — Preserve curried `@@ static` wrappers (combinators/aspects)
1. **`packages/io/src/IO/api/provideSomeLayer.ts`** (`IOAspects.provideSomeLayer`) and **`packages/io/src/IO/api/environment.ts`** (`IOAspects.provideSomeService`):
   - `IOAspects` members are curried IO aspects `(io: IO<...>) => IO<...>`.
   - Convert the primary exported function to receiver-first `@@ fluent fncts.io.IO ...` and expose a separate curried `@@ static fncts.io.IOAspects ...` wrapper (or `Pipeable(...)`).
2. **`packages/http/src/Router/api.ts`** (`get`, `post`, `put`, `patch`, `del`, `head`, `options`, `use`):
   - Convert the `@@ fluent fncts.http.Router` extensions to receiver-first functions, and preserve curried `@@ static fncts.http.RouterOps` wrappers (or check if `Router.get(path, handler)` is intended as a curried combinator; keeping `@@ static` curried preserves backwards-compatible static combinator usage per R3.1).
3. **`packages/base/src/data/string/api.ts`** (`surround`, `unappend`, `unsurround`, `under`):
   - `String.surround` is actively called in curried static form in `packages/base/src/data/Showable/util.ts` (`String.surround("`")`).
   - Convert `surround`, `unappend`, `unsurround`, `under` to `@@ fluent fncts.String` and preserve curried `@@ static fncts.StringOps` wrappers (or update `Showable/util.ts` if data-first; preserving curried `@@ static` on these 4 string combinators satisfies R3.1 cleanly without breaking `Showable/util.ts`).
4. **`packages/observable/src/Observable/api.ts`** (`scheduled`):
   - Convert the primary `scheduled` function to receiver-first `@@ fluent fncts.observable.Observable scheduled` (accepting `ObservableInput<A>` as its first parameter) and require a separate curried `@@ static fncts.observable.ObservableOps scheduled` wrapper so `Observable.scheduled(scheduler)(input)` continues to work for any `ObservableInput` (including arrays and promises).
   - Update the internal call at `packages/observable/src/Observable/api.ts:2645` from `observables[i]!.pipe(scheduled(scheduler))` to `scheduled(observables[i]!, scheduler)` (not `.scheduled(scheduler)`, because `observables[i]!` is an `ObservableInput`, not necessarily an `Observable`).

### Group B — Convert directly to receiver-first (data-first statics)
- `packages/base/src/data/Either/constructors.ts` (`Either.fromMaybe` / `Maybe.toEither`) — matches `Either.fromNullable(value, onNull)`.
- `packages/base/src/data/Either/api.ts` (`Either.map`) — matches `Functor.map(fa, f)`.
- `packages/io/src/internal/IsFatal.ts` (`IsFatal.both` + `@@ operator |`) — binary `(self, that)` matches `@@ operator`.
- `packages/io/src/IO/api/whenFiberRef.ts` (`IO.whenFiberRef`), `packages/io/src/IO/api/whenRef.ts` (`IO.whenRef`), `packages/io/src/IO/api.ts` (`IO.mapTryCatch`, `IO.whenIO`) — zero curried static call sites in the repo; receiver-first `(self, ...)` matches `IO` fluent operations.

## Special Cases Detail

1. **`packages/base/src/data/DatumEither/api.ts` (7 `export const` declarations)**:
   - Currently assign `EitherT.bimap(Datum.Functor)`, `EitherT.flatMap(Datum.Monad)`, etc., or `_.match`.
   - Convert to `@@ fluent fncts.DatumEither` functions taking `(self, ...)` and delegating to the underlying `EitherT` helper (or `_.match(self, cases)` once `Datum.match` itself is fluent!).
2. **`packages/base/src/collection/immutable/ReadonlyArray/api.ts:780 group`**, **`packages/base/src/collection/immutable/HashSet/api.ts:282 filterMap` & `:337 partitionMap`**:
   - Convert `group` to a receiver-first `@@ fluent` function taking `(self, ...)` and delegating to `chop(self, callback)` (since `chop` itself is `@@ pipeable` and is converted to receiver-first).
   - Convert `filterMap` and `partitionMap` to receiver-first `@@ fluent` functions taking `(self, ...)` and passing `self` into the unannotated curried helpers `filterMapWith(...)(f)(self)` / `partitionMapWith(...)(f)(self)`.
3. **`packages/base/src/data/Duration/api.ts:84-114`**:
   - `lessThanOrEqualTo`, `greaterThanOrEqualTo`, `lessThan`, `greaterThan` already have `@@ fluent` but are curried with `@@ pipeable-operator`. The script will uncurry them and rewrite `@@ pipeable-operator` to `@@ operator`, fixing the pre-existing mismatch.
4. **`packages/io/src/STM/api.ts:701`**:
   - Fix `@@ opipeable-operator fncts.io.STM <` to `@@ operator fncts.io.STM <` alongside uncurrying `zipLeft`.
5. **`packages/base/src/data/Guard/api.ts`**:
   - Line 24 (`refine`): already has `@@ operator fncts.Guard &&` alongside `@@ pipeable fncts.Guard refine`. Uncurrying `refine` makes both annotations consistent.
   - `is` and `assert`: each has a `// @ts-expect-error` comment before `return` that suppressed referencing the outer `u` parameter from the inner type predicate (`u is A` / `asserts u is A`). Once uncurried, `u` is in the same parameter list and the type predicates are valid, so those two obsolete `// @ts-expect-error` directives must be removed to avoid TS2578 unused-directive errors.

## Error Handling & Safety Guards

- **Abort-on-unexpected-shape**: The AST script never guesses on unrecognized AST shapes; it records them with `file:line` and reason in the report.
- **Collision guard**: If any declaration has a parameter name collision or type parameter name collision between outer and inner functions, the script flags it instead of emitting broken code.
- **Compiler as oracle**: After applying the AST transform and handling the ~17 non-standard declarations, `pnpm build` (running `tsplus` across all project references) will surface every single remaining curried direct call site, callback mismatch, or type inference regression across all packages.

## Testing & Validation Strategy

1. **Dry-run verification**: Run the AST script with `--dry-run` first and verify that:
   - Transformed count + flagged count equals the total inventory (~1,509 declarations across 245+ files).
   - Flagged list matches the known non-standard declarations.
2. **Incremental / full build check**:
   - Run `pnpm build` to verify TypeScript + tsplus compilation across all packages.
   - Fix all direct curried call sites and any type inference issues surfaced by `pnpm build`.
3. **Zero-remaining-pipeable check**:
   - Run `rg "@@ (o?pipeable|pipeable-operator|pipeable-index)\b" packages/` and confirm 0 matches.
4. **Formatting & linting**:
   - Run `pnpm format` (and `pnpm lint` if applicable) to normalize formatting on modified files.
5. **Test suite & regression validation**:
   - Add targeted regression tests for preserved curried `@@ static` wrappers (R3.1), explicitly covering:
     - `Observable.scheduled(scheduler)([1, 2])` (curried static with a non-`Observable` `ObservableInput` producing the expected values).
     - `IOAspects.provideSomeService` / `IOAspects.provideSomeLayer` (curried aspect application).
     - `Router` curried static combinators (e.g., `Router.get(...)`) and `String` curried static combinators (e.g., `String.surround(...)`).
   - Run `pnpm build-pack && CI=1 pnpm test run` across the workspace (or package-by-package with `--filter`) to confirm zero regressions, especially for operator operand order (`Duration`, `ExecutionResult`, `Intervals`, `LogLevel`, `Assertion`, `Schedule`, etc.), `Ref`/`IO`/`Stream`/`Observable`, and `base` collections.
6. **Cleanup**:
   - Delete the temporary AST transform script and confirm `git status` contains only intended library and spec changes.
