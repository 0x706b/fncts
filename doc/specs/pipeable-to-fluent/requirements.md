# Requirements: Refactor `@@ pipeable` to `@@ fluent`

## Overview

Refactor all `@@ pipeable`, `@@ pipeable-operator`, and `@@ pipeable-index` annotated extensions across the `fncts` monorepo to their receiver-first equivalents (`@@ fluent`, `@@ operator`, and `@@ index`). Perform the declaration edits using an automated TypeScript AST transformation script, then update direct/curried call sites and validate the entire workspace.

## User Stories

### US-1: Consistent receiver-first extension definitions
As a library maintainer, I want all extension functions across `packages/` to use `@@ fluent`, `@@ operator`, and `@@ index` with receiver-first parameter lists `(self, ...args)`, so that extension implementations avoid curried closure allocations, have uniform signatures, and match the repository's non-pipeable conventions.

### US-2: Automated, repeatable AST transformation
As a library maintainer, I want the refactoring of ~1,500+ pipeable declarations across ~245 files to be performed by an automated TypeScript AST transform script, so that edits are deterministic, preserve formatting/comments/annotations, and eliminate manual transcription errors.

### US-3: Safe migration of special cases and callers
As a library maintainer, I want overloaded functions, `@@ auto` evidence parameters, `__tsplusTrace` parameters, co-occurring `@@ static` annotations, and non-method call sites to be handled cleanly without breaking runtime behavior or type inference.

## Acceptance Criteria (EARS Format)

### R1. Annotation conversion
1. WHEN a declaration carries `@@ pipeable <tag> <name> [priority]` THEN the transform SHALL rewrite the annotation to `@@ fluent <tag> <name> [priority]`, preserving the tag, exposed name, and optional priority.
2. WHEN a declaration carries `@@ pipeable-operator <tag> <symbol> [priority]` (whether co-located with `@@ pipeable` or standalone) THEN the transform SHALL rewrite the annotation to `@@ operator <tag> <symbol> [priority]`, preserving the tag, operator symbol, and optional priority.
3. WHEN a declaration carries `@@ pipeable-index <tag>` THEN the transform SHALL rewrite the annotation to `@@ index <tag>`, preserving the tag.
4. IF a declaration carries a malformed pipeable annotation typo (e.g., `@@ opipeable-operator`) THEN the refactor SHALL normalize it to its intended non-pipeable annotation (`@@ operator`) and convert its signature consistently.
5. WHEN the refactor is complete THEN the repository SHALL contain zero remaining `@@ pipeable`, `@@ pipeable-operator`, or `@@ pipeable-index` annotations under `packages/`.

### R2. Signature and body uncurrying
1. WHEN a `@@ pipeable` function declaration has the curried shape `export function f<TOuter...>(...outerParams) { return <TInner...>(self: SelfType): RetType => body; }` THEN the transform SHALL uncurry it to `export function f<TInner..., TOuter...>(self: SelfType, ...outerParams): RetType { body }` (merging type parameters without losing constraints, defaults, or inference order).
2. WHEN an inner arrow function has an expression body (`=> expr`) THEN the transform SHALL preserve its semantics in the uncurried function body (`return expr;`).
3. WHEN a `@@ pipeable` function has TypeScript overload signatures (`export function f<...>(...): <...>(self: ...) => Ret;`) THEN the transform SHALL uncurry every overload signature in lockstep with the implementation, preserving type predicates (`self is ...`), overload ordering, and JSDoc comments.
4. WHEN a `@@ pipeable` function has an optional `__tsplusTrace?: string` parameter on the outer function THEN the transform SHALL keep `__tsplusTrace?: string` as the final parameter of the uncurried function.
5. WHEN a `@@ pipeable` function has `/** @@ auto */` implicit evidence parameters THEN the transform SHALL preserve each `/** @@ auto */` JSDoc annotation on its corresponding parameter in the uncurried function.
6. WHEN a `@@ pipeable` function has rest parameters (`...args`), optional parameters (`x?: T`), or default initializers (`x = def`) THEN the transform SHALL preserve them after `self` in the uncurried parameter list.
7. WHEN an outer function body executes setup statements before returning the inner function (e.g., `const decode = schema.decode; return (self) => ...`) or delegates to a curried helper call (e.g., `return filterMapWith(...)(f)`) or is declared as a variable statement (`export const foo = ...`) THEN the refactor SHALL uncurry it to a valid receiver-first `@@ fluent` declaration without altering runtime semantics.

### R3. Co-occurring `@@ static` annotations
1. WHEN a declaration carries both `@@ pipeable` and `@@ static` AND the static member is used as a curried combinator/aspect (e.g., `IOAspects.provideSomeLayer`, `IOAspects.provideSomeService`, `Router.get`/`post`/`put`/`patch`/`del`/`head`/`options`/`use`, or other curried static combinators) THEN the refactor SHALL convert the extension to receiver-first `@@ fluent` while preserving a curried `@@ static` wrapper (or `Pipeable(...)` equivalent) so curried static usage remains valid.
2. WHEN a declaration carries both `@@ pipeable` and `@@ static` AND the static member is a receiver-first constructor/operation (e.g., `Either.fromMaybe(maybe, onNothing)`) THEN the refactor SHALL convert it to receiver-first and update any static call sites accordingly.

### R4. Consumer and call-site migration
1. WHEN code calls a refactored extension via method syntax (`value.method(args...)`) or operator/index syntax (`a + b`, `xs[i]`) THEN existing call sites SHALL continue to type-check and behave identically via tsplus rewriting.
2. WHEN code in `packages/` calls a refactored function directly in curried form (`fn(args)(self)` or `pipe(self, fn(args))` or passes `fn(args)` as a callback) THEN the refactor SHALL update those call sites to either receiver-first calls (`fn(self, args)`), fluent method calls (`self.method(args)`), or arrow callbacks (`(self) => fn(self, args)`).
3. WHEN code preserves operand order in binary operators (`left <op> right`) THEN the uncurried `@@ operator` function SHALL take `(left, right)` and preserve exact evaluation semantics (including non-commutative operators such as `-`, `<`, `<=`, `>`, `>=`, `+`).

### R5. Automated AST script requirements
1. WHEN the AST transform script runs on `packages/` THEN it SHALL parse files with the TypeScript compiler API (`typescript`), apply surgical source-text edits (or AST rewrites that preserve surrounding formatting, comments, imports, and unrelated declarations), and report any declarations it could not automatically transform so none are silently skipped.
2. WHEN the AST transform script is run with a dry-run or check mode THEN it SHALL report the exact files and declarations that would be modified or flagged for manual review without writing to disk.
3. WHEN the refactoring and validation are complete THEN the temporary AST transform script SHALL be removed from the repository so no one-off tooling is left behind.

### R6. Code style, formatting, and validation
1. WHEN all edits are complete THEN formatting and linting (`pnpm format` / `eslint --fix` where applicable) SHALL conform to repository style conventions, and no barrel files shall be broken.
2. WHEN validation runs THEN `pnpm build` SHALL succeed with zero TypeScript/tsplus errors across the entire monorepo.
3. WHEN tests run via `pnpm build-pack && CI=1 pnpm test run` (across all affected packages) THEN all test suites SHALL pass without regressions.
4. WHEN preserved curried `@@ static` wrappers are introduced per R3.1 THEN targeted regression tests SHALL verify their curried calling convention and runtime behavior (including `Observable.scheduled` with a non-`Observable` `ObservableInput`, an `IOAspects` wrapper, `Router` static combinators, and `String` static combinators).

## Constraints & Exclusions

- **Breaking change**: External callers invoking exported functions directly in curried form (`fn(arg)(self)`) must migrate to `fn(self, arg)` or `self.fn(arg)`. No compatibility overloads for the old curried form will be added (except preserved curried `@@ static` wrappers per R3.1).
- **No compiler changes**: Do not modify `./tsplus/`.
- **No new permanent dependencies**: Use the existing `typescript` package already installed in the workspace for the AST transform script.
- **Unrelated pipeable helpers**: Functions that are NOT annotated with `@@ pipeable`, `@@ pipeable-operator`, or `@@ pipeable-index` (such as `pipe` itself, optics `Lens`/`Prism`/`Optional`/`Traversal` methods, or unannotated curried helpers) are out of scope unless directly required by a refactored declaration.
