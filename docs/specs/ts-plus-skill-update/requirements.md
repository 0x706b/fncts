# Requirements: ts-plus Skill Update

Status: Draft spec. Ready for review.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).

## Goal and Scope

Update `.agents/skills/ts-plus/SKILL.md` and add four reference files under `.agents/skills/ts-plus/references/` so that the `ts-plus` skill documents all user-facing `tsplus` compiler features accurately.

In scope:

- Restructuring `.agents/skills/ts-plus/SKILL.md` as a concise entry point and index linking to four topic files.
- Adding `.agents/skills/ts-plus/references/extensions.md` for type tags, companion tags, extension annotations, operator and index extensions, union unification, selection rules, and `Pipeable(f)`.
- Adding `.agents/skills/ts-plus/references/derivation.md` for `Derive<T>()`, implicit evidence, `@@ auto`, derivation rules, recursive `lazy` derivation, built-in derivation types, `unique symbol` keys, and `Lazy<A>`.
- Adding `.agents/skills/ts-plus/references/hkt.md` for `experimentalHigherKindedTypes`, `Kind<...>`, variance wrappers, bare and partial constructors, deferred applications, `Forall`, shadowing rules, covariant union unification, and supported limits.
- Adding `.agents/skills/ts-plus/references/rewrites-and-config.md` for `Do`, `@@ macro`, `lib.tsplus.d.ts` built-ins, `@@ tailRec`, `__tsplusTrace`, `@@ location`, `@@ global`, compiler configuration, `tsplus.config.json`, external annotation files, `.d.ts` emission, `tsc --lsp`, and project-based compilation limits.
- Fixing existing defects in `.agents/skills/ts-plus/SKILL.md`.
- Linking to `tsplus/docs/tsplus/reference.md` and `tsplus/docs/tsplus/higher-kinded-types.md` for compiler internals.

Out of scope:

- Modifying any file inside `tsplus/` (including `tsplus/docs/tsplus/reference.md`).
- Modifying any source code, test, or configuration file under `packages/`.
- Documenting compiler internals (Go structs, arenas, caches, inference replay algorithms, or source walkthroughs) inside the skill files.
- Adding repository-specific examples or conventions (such as `fncts.*` tags, `Schema` or `Pure` examples, or `packages/config/*` links).
- Modifying unrelated working-tree changes.

## Terms and Users

- A **skill reader** (an AI agent or developer) loads the `ts-plus` skill to read or write TypeScript code that uses `tsplus` annotations, derivation, HKT, rewrites, or compiler configuration.
- A **skill maintainer** updates the skill files when `tsplus` compiler features change.
- **`tsplus`** is the modified TypeScript compiler in `./tsplus/`.
- **`tsplus/LazyArgument`** is the compiler-recognized tag that enables automatic thunk wrapping on function parameters.

## User Stories

- As a skill reader, I want a short `SKILL.md` entry point with links to focused reference files so that I only load the topic documentation I need for a task.
- As a skill reader, I want accurate documentation of all extension annotations, priorities, and precedence rules so that I can attach and call extensions without guessing or hitting compile errors.
- As a skill reader, I want complete documentation of evidence, `Derive<T>()`, `@@ auto`, `@@ derive` rules (including `Target[ArgTag]` and `lazy`), and `Lazy<A>` so that I can write and troubleshoot type-driven derivation.
- As a skill reader, I want user-facing HKT documentation covering `Kind<...>`, variance wrappers, partial constructors, `Forall`, shadowing, and limitations so that I can use `experimentalHigherKindedTypes` safely.
- As a skill reader, I want documentation of `Do`, `@@ macro`, `@@ tailRec`, `__tsplusTrace`, `@@ location`, `@@ global`, compiler configuration, external annotation files, `.d.ts` output, and LSP support so that I can configure and debug `tsplus` projects accurately.
- As a skill maintainer, I want generic, standalone examples and links to the compiler reference manuals so that the skill stays reusable and easy to verify against `./tsplus/`.

## Acceptance Criteria

### R1. Skill Layout and Entry Point

1. WHEN a reader opens `.agents/skills/ts-plus/SKILL.md` THEN the file SHALL keep valid YAML frontmatter with `name: ts-plus` and a concise `description` summarizing extensions, derivation, HKT, and compiler rewrites.
2. WHEN a reader opens `.agents/skills/ts-plus/SKILL.md` THEN the file SHALL provide a brief overview of `tsplus`, note that JSDoc annotations separate `@@` from the command with whitespace, provide a quick-reference map, and link to all four files under `.agents/skills/ts-plus/references/`.
3. WHEN a reader opens `.agents/skills/ts-plus/SKILL.md` THEN the file SHALL stay concise (index and overview, not full reference content) and SHALL link to `../../../tsplus/docs/tsplus/reference.md` and `../../../tsplus/docs/tsplus/higher-kinded-types.md` for deeper details.

### R2. Extensions Reference (`references/extensions.md`)

1. WHEN a reader consults `references/extensions.md` THEN the file SHALL document `@@ type <tag>`, `@@ companion <tag>`, and `@@ no-inherit <tag>`, including tag inheritance, no structural matching, built-in interface tagging, export requirements, and single-variable-declaration requirements.
2. WHEN a reader consults `references/extensions.md` THEN the file SHALL document `@@ fluent`, `@@ pipeable`, `Pipeable(f)` (including single-call-signature, no-rest, and no-`this` limits), `@@ getter` (including `__tsplusTrace` support), and `@@ static` (both companion and instance tags, function and value exports).
3. WHEN a reader consults `references/extensions.md` THEN the file SHALL document callable `__call` for both static and fluent extensions.
4. WHEN a reader consults `references/extensions.md` THEN the file SHALL document `@@ index` and `@@ pipeable-index`, including read-only precedence over ordinary indexing and no writable target support.
5. WHEN a reader consults `references/extensions.md` THEN the file SHALL document `@@ operator` and `@@ pipeable-operator`, including all four operator groups (arithmetic, comparison, bitwise/shift, logical/nullish), left-to-right evaluation (including `&&`, `||`, and `??`), and error-instead-of-fallback behavior when an extension signature fails to match.
6. WHEN a reader consults `references/extensions.md` THEN the file SHALL document `@@ unify <tag>`, including first-member lookup and non-application to named union aliases.
7. WHEN a reader consults `references/extensions.md` THEN the file SHALL document priority and selection rules (ordinary members before extensions, fluent before getter and instance static, fluent before pipeable, equal-priority registration order, receiver-first before pipeable for tied operators, and no optional chaining `?.`).
8. IF an extension uses a priority less than or equal to `0` THEN `references/extensions.md` SHALL state that `parser/tsplus.go` clamps `fluent`, `pipeable`, `operator`, and `pipeable-operator` priorities `<= 0` to `0`, and SHALL note this discrepancy with `tsplus/docs/tsplus/reference.md`.

### R3. Derivation and Lazy Reference (`references/derivation.md`)

1. WHEN a reader consults `references/derivation.md` THEN the file SHALL document `Derive<T>()` and `Derive<T>("explain")`.
2. WHEN a reader consults `references/derivation.md` THEN the file SHALL document `@@ implicit` (exported variables and, when `experimentalHigherKindedTypes: true`, top-level generic function declarations), `@@ implicit local`, and implicit function parameters in scope.
3. WHEN a reader consults `references/derivation.md` THEN the file SHALL document `@@ auto` parameters, including placement after ordinary parameters, no overload retry on derivation failure, and explicit argument precedence.
4. WHEN a reader consults `references/derivation.md` THEN the file SHALL document `@@ derive nominal`, `@@ derive Target<actions> priority [no-recursion]`, and `@@ derive Target[ArgTag]<actions> priority [no-recursion]`.
5. WHEN a reader consults `references/derivation.md` THEN the file SHALL document rule evidence rest-parameter tuples and every rule action: `_`, `[]`, `|`, `&`, and `index` (including `{ key: K; value: V }` entries, preserved key types, rejection when no index signature exists, and rejection of index-signature objects without a matching provider or rule).
6. WHEN a reader consults `references/derivation.md` THEN the file SHALL note that `@@ derive` rule priorities are not clamped at `0` in `tsplus_derivation.go` (unlike extension priorities in `parser/tsplus.go`).
7. WHEN a reader consults `references/derivation.md` THEN the file SHALL document `@@ derive Target lazy` for cyclic or recursive derivation.
8. WHEN a reader consults `references/derivation.md` THEN the file SHALL document built-in derivation for literals (string, number, bigint, `true`, `false`, `null`), objects, tuples, intersections, and `unique symbol` keys (supported sources, failure cases, and runtime import rules for `import type` with `@@ location` or `importMap`).
9. WHEN a reader consults `references/derivation.md` THEN the file SHALL document `Lazy<A>` with `@@ type tsplus/LazyArgument`, including automatic thunk wrapping and exclusions (`any`, `never`, spread elements, `await`, and `yield`).

### R4. Higher-Kinded Types Reference (`references/hkt.md`)

1. WHEN a reader consults `references/hkt.md` THEN the file SHALL state that HKT requires `experimentalHigherKindedTypes: true` in `compilerOptions` and that standard TypeScript does not implement its semantics.
2. WHEN a reader consults `references/hkt.md` THEN the file SHALL document `Kind<_>`, bounded `Kind<A, B>`, variance wrappers (`Out<_>`, `In<_>`, `InOut<_>`), bare constructors (`Functor<Array>`), partial constructors (`Either<string, _>`, `F<E, _>`), nested fixed constructors, and deferred applications (`F<A>`).
3. WHEN a reader consults `references/hkt.md` THEN the file SHALL document contextual recognition and shadowing rules for `Kind`, `Out`, `In`, `InOut`, `Forall`, and `_`.
4. WHEN a reader consults `references/hkt.md` THEN the file SHALL document `Forall` quantified slots, including member lifting, signature parameter collision renaming, specialization rules, and rejection of unbound data access, copying (spread/rest), and resolved type lookup.
5. WHEN a reader consults `references/hkt.md` THEN the file SHALL document covariant union unification (`F<A> | F<B>` to `F<A | B>`) and state that invariant, contravariant, and mixed-variance kinds do not unify through that path.
6. WHEN a reader consults `references/hkt.md` THEN the file SHALL summarize key user-facing limitations in a table (feature flag off, legacy `F<_>` syntax, no inline type lambdas, full partial layout without trailing defaults, no higher-order `Kind<Kind<_>>`, dependent bounds, trailing-slot value inference fallback, no bare `F` value type, and quantified data boundaries).
7. WHEN a reader consults `references/hkt.md` THEN the file SHALL link to `../../../../tsplus/docs/tsplus/higher-kinded-types.md` for compiler internals without duplicating them.

### R5. Rewrites, Configuration, and Tooling Reference (`references/rewrites-and-config.md`)

1. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `Do` blocks, including `map`/`flatMap` rewriting, final bind behavior, explicit-equivalent example, and callback restrictions (synchronous block arrow, at least one bind, top-level single-variable initializer / expression statement / final `return`, no early or nested `return`, `await`, or `yield`).
2. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `@@ macro` built-in rules (`identity`, `remove`, `pipe`), their spread and optional-chaining limits, the fact that libraries cannot define custom macro rules, and the `lib.tsplus.d.ts` declarations (`Pipeable`, `Derive`, `Do`).
3. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `@@ tailRec` (synchronous function declarations and `const` arrow functions, direct self-calls, rejection of `try` blocks and spread arguments).
4. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `__tsplusTrace` (final optional parameter, `file:line:column` value, forwarding, explicit argument precedence, rest-parameter exclusion).
5. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `@@ location "module/path"`, `tsplus.config.json` (`importMap` and `traceMap`, first-match order, ASCII and regex constraints), and precedence (`@@ location` over `importMap`).
6. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `@@ global` imports (named imports only, non-relative module paths only, local precedence, last-registration-wins, module requirement with `export {}`).
7. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `compilerOptions` settings (`tsPlusEnabled`, `tsPlusConfig`, `tsPlusTypes`, `experimentalHigherKindedTypes`) and automatic `lib.tsplus.d.ts` inclusion (prevented by `noLib`).
8. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document external annotation JSON files (`tsPlusTypes`, `package.json`, `@tsplus-types/*`, declaration kinds, extension record fields, string `priority`, first-match wins, source `@@` annotations take precedence).
9. WHEN a reader consults `references/rewrites-and-config.md` THEN the file SHALL document `.d.ts` declaration emission, `tsc --lsp` supported and partial features (including rename limitations), project-based compilation requirements, and rejection of nonempty legacy `transformers` configuration.

### R6. Quality, Corrections, and Example Style

1. WHEN inspecting any code snippet in `SKILL.md` or `references/*.md` THEN every defect from the old `SKILL.md` SHALL be fixed (no `@@ fluent` typo under `@@ pipeable`, no `a0` vs `a` mismatch, no `Array` vs `List<A>` mismatch).
2. WHEN inspecting examples across all five files THEN every example SHALL be generic and independent of `fncts` conventions (no `fncts.*` tags, no `Schema`/`Pure`/`packages/config` references).
3. WHEN inspecting `tsplus/LazyArgument` in examples THEN the tag SHALL remain exact because it is compiler-defined.
4. WHEN inspecting relative markdown links across all five files THEN every link SHALL resolve to an existing file in the repository.
5. WHEN checking `git status` after implementation THEN only files under `.agents/skills/ts-plus/` SHALL be added or modified, and unrelated working-tree changes SHALL remain untouched.

## Edge Cases and Constraints

- Relative link depth differs between `SKILL.md` (`../../../tsplus/docs/tsplus/...` and `./references/...`) and `references/*.md` (`../../../../tsplus/docs/tsplus/...`).
- `tsplus/docs/tsplus/` links assume the `tsplus` submodule is checked out locally.
- The priority clamping discrepancy between `tsplus/docs/tsplus/reference.md` and `tsplus/tsc/internal/parser/tsplus.go` must be documented accurately in the skill without editing `tsplus/`.
- Prose across all skill files should stay clear, plain, and accurate (no invented compiler behavior).
