# Design: ts-plus Skill Update

Status: Draft spec. Ready for review.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).

## Overview

This design restructures `.agents/skills/ts-plus/` using progressive disclosure. `SKILL.md` becomes a concise overview and quick-reference index, and four focused Markdown files under `.agents/skills/ts-plus/references/` hold the full user-facing documentation for extensions, derivation, higher-kinded types, and rewrites/configuration.

Every factual claim is grounded in the checked-out `tsplus` submodule documentation and compiler source code:

- `tsplus/docs/tsplus/reference.md`
- `tsplus/docs/tsplus/higher-kinded-types.md`
- `tsplus/tsc/internal/parser/tsplus.go`
- `tsplus/tsc/internal/checker/tsplus_derivation.go`
- `tsplus/tsc/internal/checker/tsplus_macros.go`
- `tsplus/tsc/internal/bundled/libs/lib.tsplus.d.ts`

All examples use generic, standalone domain types (`Box`, `Option`, `Either`, `Show`, `Eq`, `Functor`, `Runner`, `Cell`) and avoid repository-specific `fncts` conventions.

## Architecture

```text
.agents/skills/ts-plus/
├── SKILL.md                         (entry point, JSDoc syntax note, map, links)
└── references/
    ├── extensions.md                (tags, methods, getters, statics, __call, index, operators, unify)
    ├── derivation.md                (Derive, implicit, auto, derive rules, lazy, built-in types, Lazy<A>)
    ├── hkt.md                       (Kind, variance, constructors, Forall, shadowing, union unify, limits)
    └── rewrites-and-config.md       (Do, macro, tailRec, trace, location, global, tsconfig, JSON, emit, LSP)
```

Relative link targets from each location:

- From `.agents/skills/ts-plus/SKILL.md`:
  - Topic files: `./references/extensions.md`, `./references/derivation.md`, `./references/hkt.md`, `./references/rewrites-and-config.md`
  - Compiler docs: `../../../tsplus/docs/tsplus/reference.md`, `../../../tsplus/docs/tsplus/higher-kinded-types.md`
- From `.agents/skills/ts-plus/references/*.md`:
  - Sibling files: `./extensions.md`, `./derivation.md`, `./hkt.md`, `./rewrites-and-config.md`
  - Compiler docs: `../../../../tsplus/docs/tsplus/reference.md`, `../../../../tsplus/docs/tsplus/higher-kinded-types.md`

Note on path depth: `.agents/skills/ts-plus/` is 3 directories below repo root (`.agents` / `skills` / `ts-plus`), so `../../../` reaches repo root. `.agents/skills/ts-plus/references/` is 4 directories below repo root, so `../../../../` reaches repo root.

## Components and Interfaces

### 1. `.agents/skills/ts-plus/SKILL.md` (modify)

Frontmatter:

```yaml
---
name: ts-plus
description: User-facing reference for tsplus JSDoc annotations, extensions, derivation, higher-kinded types, rewrites, and compiler configuration
---
```

Sections:

- Overview: brief description of `tsplus` as a modified TypeScript compiler driven by JSDoc annotations (`/** @@ command ... */`, with whitespace after `@@`) that compiles to plain JavaScript without mutating prototypes. Note project-based compilation requirement and link to `lib.tsplus.d.ts` built-ins (`Do`, `Derive`, `Pipeable`).
- Quick-Reference Map: compact table grouping every user-facing feature area (Extensions, Derivation & `Lazy<A>`, Higher-Kinded Types, Rewrites & Configuration) with its main tags/syntax and a link to its file in `./references/`.
- Core Requirements: short checklist reminding readers of the two things that trip people up most often (exported declarations / single variable declarations for extensions, and `@@ location` or `importMap` for cross-file generated imports).
- Further Reading: links to `../../../tsplus/docs/tsplus/reference.md` and `../../../tsplus/docs/tsplus/higher-kinded-types.md`.

Target size: roughly 60 to 100 lines.

### 2. `.agents/skills/ts-plus/references/extensions.md` (new)

Covers:

1. Extension declarations and tags (`@@ type <tag>`, `@@ companion <tag>`, `@@ no-inherit <tag>`), inheritance, no structural matching, built-in interface tagging, export requirement, single-variable-declaration requirement, and shared `Box<A>` example setup.
2. Fluent methods (`@@ fluent <tag> <name> [priority]`) with compiled output.
3. Pipeable methods (`@@ pipeable <tag> <name> [priority]`) with compiled output and `Pipeable(f)` helper (single named variable declaration, single call signature, no rest parameters, no explicit `this` parameter).
4. Getters (`@@ getter <tag> <name>`) with compiled output and optional `__tsplusTrace` parameter note.
5. Static members (`@@ static <tag> <name>`) for companion functions/values and instance-tag values.
6. Callable extensions (`__call`) for both static (`Box(2)`) and fluent (`box(f)`).
7. Index extensions (`@@ index <tag>` and `@@ pipeable-index <tag>`), read-only semantics, and precedence over ordinary index lookup.
8. Operator extensions (`@@ operator <tag> <symbol> [priority]` and `@@ pipeable-operator <tag> <symbol> [priority]`), full operator table across arithmetic, comparison, bitwise/shift, and logical/nullish groups, left-to-right operand evaluation (including `&&`, `||`, `??`), left-before-right lookup, and error-instead-of-fallback behavior.
9. Selection, priority, and limits: ordinary members before extensions, fluent before getter and instance static, fluent before pipeable, equal-priority registration order, receiver-first before pipeable for tied operators, no optional chaining (`?.`), and the verified priority-clamping note from `tsplus/tsc/internal/parser/tsplus.go` lines 351 to 368 (values `<= 0` clamp to `0`, contradicting the `-1` example in `reference.md`).
10. Union unification (`@@ unify <tag>`), first-member lookup, return-type-only effect, and non-application to named union aliases.
11. Link to `../../../../tsplus/docs/tsplus/reference.md`.

### 3. `.agents/skills/ts-plus/references/derivation.md` (new)

Covers:

1. Concepts: evidence and derivation.
2. Summary table: `Derive<T>()`, `Derive<T>("explain")`, `@@ implicit`, `@@ implicit local`, `@@ derive nominal`, `@@ derive Target<actions> priority [no-recursion]`, `@@ derive Target[ArgTag]<actions> priority [no-recursion]`, `@@ derive Target lazy`, and `/** @@ auto */`.
3. Evidence providers: exported `@@ implicit` variables, top-level generic `@@ implicit` factory functions when `experimentalHigherKindedTypes: true` (per `parser/tsplus.go` lines 245 to 250), `@@ implicit local`, and function parameters in scope.
4. `@@ auto` parameters: ordering after ordinary parameters, signature selection before derivation, no overload retry on failure, and explicit argument precedence.
5. Derivation rules: rest-parameter tuple evidence, rule actions (`_`, `[]`, `|`, `&`, `index`), `Target[ArgTag]` tag matching (per `tsplus_derivation.go` lines 470 to 488), priority ordering (noting no clamping of negative numbers in `tsplus_derivation.go`), `no-recursion`, and `lazy` rules for cyclic types.
6. Built-in derivation: literals (string, number, bigint, `true`, `false`, `null`), objects, tuples, intersections, and failure for broad types such as `number` without evidence.
7. `unique symbol` object property keys: supported sources (local/module `const` initialized before call, unshadowed `Symbol.*`, exported namespace member or accessible `static readonly` class member), failure cases, and cross-module runtime import vs `import type` with `@@ location` / `importMap` rules.
8. `Lazy<A>` and `@@ type tsplus/LazyArgument`: automatic thunk wrapping example and exclusions (`any`, `never`, spread elements, `await`, `yield`).
9. Link to `../../../../tsplus/docs/tsplus/reference.md`.

### 4. `.agents/skills/ts-plus/references/hkt.md` (new)

Covers:

1. Enabling HKT: `experimentalHigherKindedTypes: true` in `compilerOptions` and non-standard semantics.
2. Source forms table: `Kind<_>`, `Kind<string, number>`, `Out<_>`, `In<_>`, `InOut<_>`, `Functor<Array>`, `Either<string, _>`, `F<E, _>`, `Either<Forall, _>`, and `F<A>`.
3. Short end-to-end generic example (`Box<A>`, `Functor<F extends Kind<_>>`, `Functor<Box>`, and partial `Either<string, _>`).
4. Contextual recognition and shadowing rules for `Kind`, `Out`, `In`, `InOut`, `Forall`, and `_`.
5. `Forall` quantified slots: distinction from `_`, `any`, and `unknown`; member lifting and parameter renaming example (`Runner<Either<Forall, _>>`); specialization direction; and boundaries on data access, object spread/rest copying, and resolved type lookup.
6. Variance and union unification: kind satisfaction versus deferred-application relation, and covariant `F<A> | F<B>` unification into `F<A | B>` (excluding invariant, contravariant, and mixed-variance kinds).
7. User-facing limitations table covering every boundary in `higher-kinded-types.md` (feature flag off, legacy `F<_>` syntax, no inline type lambdas, full partial layout without trailing defaults, no higher-order `Kind<Kind<_>>`, dependent bounds, trailing-slot value inference fallback, no bare `F` value type, and quantified data boundaries).
8. Link to `../../../../tsplus/docs/tsplus/higher-kinded-types.md` for compiler internals and regression tests.

### 5. `.agents/skills/ts-plus/references/rewrites-and-config.md` (new)

Covers:

1. `Do` blocks: `Option<A>` example with `map` and `flatMap`, compiled explicit equivalent, final bind with `return $(...)`, and callback restrictions (synchronous block arrow, at least one bind, allowed bind positions, no early/nested `return`, `await`, or `yield`).
2. Built-in rewrites and macros: `@@ macro identity`, `@@ macro remove`, `@@ macro pipe` (spread and optional-chaining limits, no custom library macros), and `lib.tsplus.d.ts` built-ins (`Pipeable`, `Derive`, `Do`).
3. Trace injection: final optional `__tsplusTrace` parameter, `file:line:column` value, forwarding from enclosing functions, explicit argument precedence, and rest-parameter exclusion.
4. Tail-call optimization: `@@ tailRec` on synchronous function declarations and `const` arrow functions, direct self-calls, and rejected forms (`try` blocks, spread arguments, non-tail expressions).
5. Module paths and `tsplus.config.json`: `@@ location "module/path"`, `importMap` and `traceMap` JSON format, precedence (`@@ location` over `importMap`), first-match order, ASCII and regex restrictions.
6. Global imports: `@@ global`, named imports only, non-relative module specifier only, local precedence, last registration wins, and `export {}` requirement to make a file a module.
7. Compiler configuration (`compilerOptions`): `tsPlusEnabled`, `tsPlusConfig`, `tsPlusTypes`, `experimentalHigherKindedTypes`, and automatic `lib.tsplus.d.ts` inclusion (suppressed by `noLib`).
8. External annotation JSON files: resolution order (`tsPlusTypes`, `package.json`, `@tsplus-types/*`), JSON schema example, declaration kinds (`const`, `function`, `interface`, `class`, `type`), extension fields (`kind`, `typeName`, `name`, `priority` as string), first-match file wins, and source `@@` annotation precedence.
9. Output, editor, and project-mode limits: `.d.ts` declaration preservation, `tsc --lsp` supported features and rename limit, project-based compilation requirement, and rejection of nonempty legacy `transformers` configuration.
10. Link to `../../../../tsplus/docs/tsplus/reference.md`.

## Key Decisions

### Decision: Progressive-Disclosure Multi-File Layout

**Context:** Covering all user-facing `tsplus` features in a single `SKILL.md` produces a large document loaded on every activation.

**Options Considered:**
1. Single `SKILL.md` - Pros: one file to open / Cons: always loads unrelated sections (for example HKT and external JSON) into context.
2. Concise `SKILL.md` + 4 files under `references/` - Pros: small entry point, focused topic files / Cons: requires resolving relative links.
3. Thin index linking directly to `tsplus/docs/tsplus/` - Pros: minimal duplication / Cons: exposes compiler internals and misses `Target[ArgTag]` and priority-clamping details.

**Decision:** Option 2 (concise `SKILL.md` + 4 reference files).

**Rationale:** Balances completeness, low context overhead, and standalone generic documentation.

### Decision: Purely Generic Examples

**Context:** The skill lives inside `fncts`, whose packages use `fncts.*` tags and domain types like `Schema` and `Pure`.

**Options Considered:**
1. Generic examples + `fncts` notes - Pros: local context / Cons: mixes compiler semantics with repo conventions.
2. Purely generic examples - Pros: clean, reusable, matches `reference.md` / Cons: does not illustrate `fncts`-specific naming.
3. Examples copied from `fncts` modules - Pros: real code / Cons: brittle and noisy.

**Decision:** Option 2 (purely generic examples), keeping `tsplus/LazyArgument` because it is compiler-defined.

**Rationale:** Explicitly chosen during interactive design.

### Decision: Document Parser-Verified Discrepancies Directly

**Context:** Three facts in the compiler source differ from or expand on `tsplus/docs/tsplus/reference.md`:
1. `parser/tsplus.go` clamps `fluent`, `pipeable`, `operator`, and `pipeable-operator` priorities `<= 0` to `0`, whereas `reference.md` shows `-1`.
2. `tsplus_derivation.go` does not clamp negative `@@ derive` rule priorities and supports `Target[ArgTag]<...>` rule keys.
3. `parser/tsplus.go` enables `@@ implicit` on top-level generic function declarations when `experimentalHigherKindedTypes: true`.

**Decision:** Document the verified compiler behavior in the skill files and mention the `reference.md` priority discrepancy explicitly. Do not modify `tsplus/`.

**Rationale:** Prevents misleading guidance while honoring the out-of-scope boundary on `./tsplus/`.

## Error Handling and Discrepancy Strategy

- Every syntax limit and compile-time rejection documented in `reference.md` and `higher-kinded-types.md` is placed directly next to the feature it applies to.
- Existing incorrect examples in `SKILL.md` are replaced rather than patched piecemeal.
- If a compiler detail is not verified in the inspected docs or Go files, omit it instead of guessing.

## Testing and Verification Strategy

Because this change adds and updates Markdown skill files only, no build or unit test suite applies. Verification consists of:

1. Link check: verify every relative Markdown link across `SKILL.md` and `references/*.md` resolves to an existing file on disk.
2. Accuracy check: verify all `@@` directive names, operator symbols, macro names, JSON fields, and `compilerOptions` keys match `parser/tsplus.go`, `tsplus_derivation.go`, `tsplus_macros.go`, `lib.tsplus.d.ts`, `reference.md`, and `higher-kinded-types.md`.
3. Snippet check: confirm consistent variable names, types, and `@@` tags across every TypeScript example, confirming all three legacy `SKILL.md` bugs are gone.
4. Purity check: search `.agents/skills/ts-plus/` for `fncts`, `Schema`, `Pure`, and `packages/config` to confirm examples stay generic.
5. Git scope check: run `git status` and `git diff --stat` to confirm only `.agents/skills/ts-plus/` (plus this spec if kept) changed and unrelated working-tree modifications remain intact.
