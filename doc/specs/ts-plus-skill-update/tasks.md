# Tasks: ts-plus Skill Update

Status: Draft spec. Ready for review.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Create Reference Files

- [x] 1.1 Create `.agents/skills/ts-plus/references/extensions.md`
  - Document `@@ type`, `@@ companion`, and `@@ no-inherit`, including inheritance, no structural matching, built-in interface tagging, export requirements, and single-variable-declaration requirements.
  - Document `@@ fluent`, `@@ pipeable`, `Pipeable(f)` and its signature limits, `@@ getter` (with `__tsplusTrace` note), and `@@ static` (companion and instance, function and value).
  - Document callable `__call` (static and fluent), `@@ index` and `@@ pipeable-index`, `@@ operator` and `@@ pipeable-operator` (with full four-group operator table, left-to-right evaluation, and error-instead-of-fallback behavior), and `@@ unify`.
  - Document precedence, selection order, equal-priority tie-breaking, no optional chaining, and the `parser/tsplus.go` priority clamping behavior (`<= 0` clamped to `0`) versus the `-1` example in `tsplus/docs/tsplus/reference.md`.
  - Use consistent generic `Box<A>` examples with matching identifiers and link to `../../../../tsplus/docs/tsplus/reference.md`.
  - _Requirements: R2.1, R2.2, R2.3, R2.4, R2.5, R2.6, R2.7, R2.8, R6.1, R6.2_

- [x] 1.2 Create `.agents/skills/ts-plus/references/derivation.md`
  - Document `Derive<T>()` and `Derive<T>("explain")`.
  - Document `@@ implicit` (exported variables and top-level generic factory functions under `experimentalHigherKindedTypes: true`), `@@ implicit local`, implicit function parameters, and `@@ auto` (ordering, no overload retry, explicit precedence).
  - Document `@@ derive nominal`, `@@ derive Target<actions> priority [no-recursion]`, `@@ derive Target[ArgTag]<actions> priority [no-recursion]`, rest-parameter tuple evidence, actions (`_`, `[]`, `|`, `&`, `index`), non-clamped negative rule priorities, and `@@ derive Target lazy`.
  - Document built-in literal, object, tuple, intersection, and `unique symbol` key derivation (supported sources, failure cases, and runtime import versus `import type` with `@@ location` / `importMap`).
  - Document `Lazy<A>` with `@@ type tsplus/LazyArgument` and wrapping exclusions (`any`, `never`, spread, `await`, `yield`).
  - Use generic examples and link to `../../../../tsplus/docs/tsplus/reference.md`.
  - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R3.9, R6.2, R6.3_

- [x] 1.3 Create `.agents/skills/ts-plus/references/hkt.md`
  - Document `experimentalHigherKindedTypes: true` and the non-standard semantics.
  - Document `Kind<_>`, bounded `Kind<A, B>`, `Out<_>`, `In<_>`, `InOut<_>`, bare constructors, partial constructors, nested fixed constructors, and deferred `F<A>` with a short generic walkthrough (`Box`, `Functor`, `Either`).
  - Document contextual recognition and shadowing rules for `Kind`, `Out`, `In`, `InOut`, `Forall`, and `_`.
  - Document `Forall` quantified slots, member lifting and renaming (`Runner<Either<Forall, _>>`), specialization rules, and boundaries on data access, copying, and resolved type lookup.
  - Document covariant union unification (`F<A> | F<B>` to `F<A | B>`), the user-facing limitations table, and link to `../../../../tsplus/docs/tsplus/higher-kinded-types.md`.
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R4.6, R4.7, R6.2_

- [x] 1.4 Create `.agents/skills/ts-plus/references/rewrites-and-config.md`
  - Document `Do` blocks with generic `Option<A>` example, explicit equivalent, final bind, and callback restrictions.
  - Document `@@ macro` (`identity`, `remove`, `pipe`), `lib.tsplus.d.ts` built-ins (`Pipeable`, `Derive`, `Do`), `@@ tailRec` and its restrictions, and `__tsplusTrace`.
  - Document `@@ location`, `tsplus.config.json` (`importMap`, `traceMap`, regex/ASCII rules, precedence), and `@@ global` imports and limits.
  - Document `compilerOptions` (`tsPlusEnabled`, `tsPlusConfig`, `tsPlusTypes`, `experimentalHigherKindedTypes`), automatic `lib.tsplus.d.ts` inclusion / `noLib`, external annotation JSON format and resolution rules, `.d.ts` output, `tsc --lsp` limits, project-based compilation requirement, and legacy `transformers` rejection.
  - Link to `../../../../tsplus/docs/tsplus/reference.md`.
  - _Requirements: R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R5.7, R5.8, R5.9, R6.2_

## 2. Rewrite Skill Entry Point

- [x] 2.1 Rewrite `.agents/skills/ts-plus/SKILL.md`
  - Keep `name: ts-plus` and update `description` in YAML frontmatter.
  - Write a concise overview covering JSDoc `@@` whitespace syntax, zero-prototype-mutation compilation, `lib.tsplus.d.ts` built-ins, and project-based compilation requirement.
  - Add a compact quick-reference table linking to all four files under `./references/`.
  - Add short core authoring reminders (exports, single variable declarations, module paths) and links to `../../../tsplus/docs/tsplus/reference.md` and `../../../tsplus/docs/tsplus/higher-kinded-types.md`.
  - Verify all old `SKILL.md` typos and mismatches are removed.
  - _Requirements: R1.1, R1.2, R1.3, R6.1, R6.2_

## 3. Verify Output and Scope

- [x] 3.1 Verify relative links across `SKILL.md` and `references/*.md`
  - Confirm every relative markdown link resolves to an existing file on disk.
  - _Requirements: R1.2, R1.3, R4.7, R6.4_

- [x] 3.2 Verify technical accuracy, snippet consistency, and example purity
  - Cross-check all annotations, operator symbols, macros, JSON fields, and `compilerOptions` keys against the `tsplus` reference docs and Go source files.
  - Confirm every code example has matching variable names, types, and `@@` tags.
  - Confirm no `fncts`-specific identifiers or repo paths appear in examples while `tsplus/LazyArgument` remains intact.
  - _Requirements: R2.8, R3.6, R6.1, R6.2, R6.3_

- [x] 3.3 Check working tree scope
  - Run `git status` and `git diff --stat` to confirm only `.agents/skills/ts-plus/` files (and spec files if intended) changed and unrelated working-tree modifications remain untouched.
  - _Requirements: R6.5_
