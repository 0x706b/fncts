# Tasks: Refactor `@@ pipeable` to `@@ fluent`

## 1. Build and Verify the Temporary AST Transform Script

- [x] 1.1 Write the temporary TypeScript AST transform script
  - Create a temporary Node.js ESM script (e.g., `/tmp/pipeable-to-fluent.mjs`) using the workspace `typescript` compiler API.
  - Support `--dry-run`, `--write`, and `--filter <substr>` CLI flags.
  - Implement JSDoc tag rewriting (`@@ pipeable` -> `@@ fluent`, `@@ pipeable-operator` / `@@ opipeable-operator` -> `@@ operator`, `@@ pipeable-index` -> `@@ index`).
  - Implement surgical text-edit uncurrying for:
    - Single `FunctionDeclaration` with block or expression arrow/function body.
    - Multi-statement outer bodies ending in `return (self) => ...`.
    - Overloaded `FunctionDeclaration` groups (uncurrying all overload signatures and the implementation in lockstep).
    - Type parameter merging (`[...innerNoDef, ...outerNoDef, ...innerDef, ...outerDef]`).
    - Parameter merging preserving `/** @@ auto */`, `__tsplusTrace?: string`, rest/optional/default parameters, and ordinary leading comments.
  - Flag (do not blindly copy) outer-body TypeScript error-suppression directives (`@ts-expect-error`, `@ts-ignore`) for explicit review.
  - Skip and report non-standard declarations (`export const`, `return CallExpression`, unexpected shapes, collisions) and list co-tagged `@@ static` declarations.
  - _Requirements: R1.1–R1.4, R2.1–R2.7, R5.1–R5.2_

- [x] 1.2 Run `--dry-run` across `packages/` and audit the report
  - Execute the script in `--dry-run` mode on `packages/`.
  - Confirm that total transformed + flagged declarations matches the full codebase inventory and that no unexpected shapes appear.
  - Spot-check sample diffs (overloaded functions, `/** @@ auto */`, `__tsplusTrace`, type parameter defaults, `@@ pipeable-operator`, `@@ pipeable-index`).
  - _Requirements: R5.1–R5.2_

## 2. Apply Automated Transform & Handle Non-Standard Declarations

- [x] 2.1 Run the AST transform script in `--write` mode across `packages/`
  - Apply automated edits to all standard `@@ pipeable`, `@@ pipeable-operator`, `@@ opipeable-operator`, and `@@ pipeable-index` declarations.
  - Verify `git diff --stat` looks clean and matches expected ~245 files.
  - _Requirements: R1.1–R1.4, R2.1–R2.6, R5.1_

- [x] 2.2 Refactor flagged `export const` and `return CallExpression` declarations
  - `packages/base/src/data/DatumEither/api.ts`: convert the 7 `export const` declarations (`bimap`, `flatMap`, `map`, `mapLeft`, `matchEither`, `orElse`, `zipWith`) to `@@ fluent fncts.DatumEither` functions.
  - `packages/base/src/collection/immutable/ReadonlyArray/api.ts`: convert `group` to `@@ fluent`.
  - `packages/base/src/collection/immutable/HashSet/api.ts`: convert `filterMap` and `partitionMap` to `@@ fluent`.
  - Verify the 5 multi-statement outer bodies (`IncomingMessage/api.ts` x3, `Vector/api.ts:345`, `Observable/api.ts:2610`).
  - Remove the now-obsolete `// @ts-expect-error` directives in `packages/base/src/data/Guard/api.ts` (`is` and `assert`) and review any other flagged suppression directives.
  - _Requirements: R1.1, R2.7_

- [x] 2.3 Handle co-occurring `@@ static` declarations (Group A & Group B)
  - Preserve curried `@@ static` wrappers where needed while converting extensions to `@@ fluent`:
    - `packages/io/src/IO/api/provideSomeLayer.ts` (`IOAspects.provideSomeLayer`)
    - `packages/io/src/IO/api/environment.ts` (`IOAspects.provideSomeService`)
    - `packages/http/src/Router/api.ts` (`get`, `post`, `put`, `patch`, `del`, `head`, `options`, `use`)
    - `packages/base/src/data/string/api.ts` (`surround`, `unappend`, `unsurround`, `under`)
    - `packages/observable/src/Observable/api.ts` (`scheduled` — require a separate curried `@@ static fncts.observable.ObservableOps scheduled` wrapper and update line 2645 to call `scheduled(observables[i]!, scheduler)`)
  - Verify Group B receiver-first statics (`Either.fromMaybe`, `Either.map`, `IsFatal.both`, `IO.whenFiberRef`, `IO.whenRef`, `IO.mapTryCatch`, `IO.whenIO`).
  - _Requirements: R3.1–R3.2_

- [x] 2.4 Verify zero remaining pipeable annotations
  - Run `rg "@@ (o?pipeable|pipeable-operator|pipeable-index)\b" packages/` and confirm zero matches.
  - _Requirements: R1.5_

## 3. Migrate Call Sites and Fix Type Checking

- [x] 3.1 Run `pnpm build` and migrate direct curried call sites
  - Run `pnpm build` to collect all compiler diagnostics across the monorepo.
  - Update direct curried calls (`fn(args)(self)`, `pipe(self, fn(args))`, and curried callbacks) to receiver-first calls (`fn(self, args)`), fluent calls (`self.fn(args)`), or arrow callbacks.
  - Resolve any type inference edge cases resulting from merged type parameter lists.
  - Re-run `pnpm build` until the entire monorepo compiles with zero errors.
  - _Requirements: R4.1–R4.3, R6.2_

## 4. Format, Test, and Clean Up

- [x] 4.1 Format and lint modified files
  - Run `pnpm format` (and check lint/barrel files as needed) to align all modified files with repository style guidelines.
  - _Requirements: R6.1_

- [x] 4.2 Add regression tests for preserved curried `@@ static` wrappers
  - Verify `Observable.scheduled(scheduler)([1, 2])` accepts a non-`Observable` `ObservableInput` and emits the expected values.
  - Verify `IOAspects.provideSomeService` / `IOAspects.provideSomeLayer` work in curried aspect form.
  - Verify `Router` and `String` preserved curried static combinators work as expected.
  - _Requirements: R3.1, R6.4_

- [x] 4.3 Build packages and run test suites
  - Run `pnpm build` followed by `pnpm build-pack && CI=1 pnpm test run` across all affected packages.
  - Investigate and fix any test failures (paying special attention to operator operand ordering and runtime behavior).
  - _Requirements: R4.3, R6.2–R6.4_

- [x] 4.4 Remove temporary AST transform script and verify final diff
  - Delete the temporary AST script.
  - Run `git status` and confirm no temporary files or unintended changes remain.
  - _Requirements: R5.3_
