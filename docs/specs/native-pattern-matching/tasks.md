# Tasks: Native pattern matching

Status: Implementation complete. The checklist records the work in `packages/pattern`.

[Requirements](./requirements.md) · [Design](./design.md)

## Execution rules

Follow the order below. The early tasks establish compiler feasibility while the existing root wrapper stays in place. Use direct imports from the new modules for early fixtures, and switch package-root integration fixtures when the native surface is ready. Do not remove the wrapper before its replacement passes the compiler and runtime cases.

Preserve unrelated working-tree changes. Read `.agents/skills/ts-plus/SKILL.md` and its derivation reference before authoring annotations. Follow the custom testing conventions in `.agents/skills/testing-base/SKILL.md`. Use adjacent generated barrels, not new `index.ts` files. The existing root `src/index.ts` stays because published entry points name it.

If an early compiler fixture cannot meet the approved inference, derivation, or analysis contract, stop and ask the user. Do not edit the compiler, weaken acceptance criteria, expand guard repairs, or silently replace automatic evidence with a different API. Keep implementation tasks unchecked until their stated checks pass. Run `pnpm build` before packed tests. A test command that discovers no tests is not a passing validation.

## 1. Establish the native module and compiler-test foundation

- [x] 1.1. Wire module resolution and package test discovery.
  - Add the `@fncts/pattern/*` source-path mapping in `packages/config/tsconfig.base.json` beside its existing root alias.
  - Add pattern's `vitest.config.ts` using existing workspace aliases and `build/test/**/*.test.js` discovery. Keep the shared bundler and alias implementation unchanged.
  - Add only direct workspace dependencies and tsconfig references needed by base/typelevel/test imports. Preserve `ts-pattern` in pattern until task 8.1 and preserve codegen throughout. Update `pnpm-lock.yaml` for dependency edits.
  - Add a minimal real emitted test to establish that build, test compilation, and Vitest discovery work.
  - Completion: the package test command discovers and executes the fixture after the required build sequence.
  - _Requirements: R10.2, R10.4, R10.6, R11.1, R11.5. Design: D2–D3, D8._

- [x] 1.2. Define pattern, builder, and execution-evidence contracts.
  - Add `Pattern/definition.ts`, `PatternMatcher/definition.ts`, `Match/definition.ts`, adjacent barrels, and error types at the paths in D3.
  - Define readonly tagged node variants, the nominal evidence interface, prepared match result and capture shape, and readonly builder modes. Export protocol types needed by explicit evidence.
  - Define the static successful-input, selection, and remaining-type boundaries without collapsing them into one approximation.
  - Add compiler assertions for unique node markers, builder modes, and explicit protocol implementations. No runtime prototype methods or compiler changes.
  - Completion: foundational types and marker imports compile without changing the current root wrapper.
  - _Requirements: R1, R2.1, R6, R8. Design: D3–D6._

- [x] 1.3. Prove automatic-evidence and contextual-inference signatures with a small vertical fixture.
  - Add the minimal literal/node/object execution rules and standalone operations needed to exercise a new-module `withPattern` call with one literal object branch. Keep runtime behavior limited to what the fixture proves, without exporting an unfinished root replacement.
  - Prove inline literal preservation, contextual handler typing, automatic evidence, local implicit selection, explicit override, generic evidence forwarding, and cross-module runtime imports.
  - Exercise a usable unique-symbol object key and a missing-evidence negative fixture. Prove an explicit plain `boolean` return for `isMatching`, with unchanged input types in both branches for a union-valued literal and a rejecting `Guard<number>`. Put expected-error calls in never-invoked functions.
  - Completion: compiler assertions and a real runtime test confirm the fixture uses the intended evidence. If it fails because of compiler limits, stop before broad implementation.
  - _Requirements: R6.1–R6.3, R6.6–R6.7, R8.4, R11.2. Design: D4.2, D6.3, D9._

- [x] 1.4. Prove bounded-analysis feasibility before broad API implementation.
  - Add the initial production finite-expansion helpers and compiler fixtures for depth 7/8/9 and case counts 63/64/65, including a Cartesian product and an original union already beyond budget.
  - Prove that expansion stops before constructing a 65th case, preserves an unresolved remainder, and permits a later whole-value wildcard to discharge that remainder through a minimal remaining-type fixture. Include a small dense tuple fixture showing complete dense subtraction exhausts the tuple while an incomplete dense match projects back to its original tuple type.
  - Reuse these helpers and fixtures in task 5.1. Do not create a second disposable coverage algorithm or implement the full classifier at this stage.
  - Completion: the approved boundary fixtures compile without uncontrolled instantiation errors before tasks 2–4 begin. If the current compiler cannot support this contract, stop and ask the user.
  - _Requirements: R8.5, R9.5–R9.7, R11.3. Design: D6.3, D9._

## 2. Implement native patterns and preparation

- [x] 2.1. Implement literal, primitive, object, tuple, and array preparation and execution.
  - Complete the corresponding exported derivation rules and primitive implicit leaves in `PatternMatcher/derivations.ts`.
  - Implement SameValueZero literals, wildcard and primitive nodes, exact tuples, and array nodes. Assume dense candidates: inspect every numeric index and return no match when any index is a hole.
  - Implement own-enumerable pattern-key validation, inherited candidate lookup, symbol fields, one read per visited node field/index, and explicit rejection of missing/hidden unsupported pattern fields.
  - Reject unsupported raw shapes and cycles using per-preparation active-path tracking. Permit acyclic sharing. Keep candidate checks deferred.
  - Add `patterns.test.ts` cases for empty/single/multiple inputs, `NaN`, infinities, signed zero, tuple length mismatches, rejection of holes and inherited numeric properties, nulls, inherited fields, callable candidates with fields, symbols, cycles, shape mismatch, and original thrown accessor values.
  - Completion: strict native tuple/object behavior does not delegate to the looser Guard derivations and all runtime cases use public new-module operations.
  - _Requirements: R2.1, R2.4, R3–R4, R6.1, R6.7. Design: D4.1–D4.3._

- [x] 2.2. Implement optional, union, intersection, negation, and predicate nodes.
  - Add the constructors and evidence rules with the presence semantics in D4.3. Reject empty unions/intersections and statically unsupported raw pattern forms.
  - Keep missing fields distinct from present `undefined`. Support absence through optional selection, union, and intersection composition, but never through bare wildcard, literal `undefined`, predicate, type node, or `not`.
  - Preserve short-circuit order and propagate predicate/property failures unchanged.
  - Add runtime cases for missing/undefined/defined values, nested logical composition, non-matching alternatives, and predicates that count calls or throw.
  - Completion: construction does not call matching callbacks and all short-circuit tests prove exact callback order.
  - _Requirements: R2.1–R2.4, R4.2–R4.3, R5. Design: D4.1–D4.3._

- [x] 2.3. Implement guard-backed type patterns.
  - Add `P.type<A>()` with a trailing automatic `Guard<A>` parameter and support explicit guard arguments.
  - Store the guard without calling it during construction. Use its `is` only when the pattern executes.
  - Add runtime and compiler tests for automatic primitives/structures, explicit rejecting guards, local implicit guards, generic forwarding, missing guard evidence, and exception propagation.
  - Document fixture expectations based on the existing Guard contract rather than adding guard fixes.
  - Completion: successful matches narrow to `A`, and a rejecting `Guard<number>` cannot make a numeric case disappear from coverage.
  - _Requirements: R5.5, R6.4–R6.7, R8.3. Design: D4.2–D4.3, D7._

## 3. Implement compositional captures

- [x] 3.1. Prepare and validate capture shapes.
  - Implement named and anonymous `select` forms and capture metadata for structural, optional, array, union, and intersection nodes.
  - Reject mixed modes, duplicate names or anonymous sites on one successful path, captures under `not`, widened/union names, and alternatives with different names or collection structures.
  - Permit the same syntactic site to repeat through an array and matching shapes across separate union alternatives.
  - Add positive/negative compiler fixtures and runtime invalid-pattern cases for unsafe inputs that bypass static checks.
  - Completion: empty arrays and skipped optional nodes still have complete declared capture shape, and invalid composition never silently overwrites a capture.
  - _Requirements: R4.7, R7.4–R7.9, R11.2. Design: D4.1, D4.4._

- [x] 3.2. Evaluate selections transactionally.
  - Add branch-local capture state and successful-child merges in `internal/captures.ts` or the named evidence modules where appropriate.
  - Aggregate arrays in order, preserve nested collection structure, and produce `undefined` for skipped optional captures.
  - Build fresh null-prototype named records and handle `__proto__`, `constructor`, and `toString` as data.
  - Add tests for filtered captures, empty/nested arrays, optional composition, failed-union/intersection/branch rollback, selected object identity, special names, and dense element capture behavior (sparse tuples miss `[P.select("element", undefined)]`).
  - Completion: failed attempts leave no selection residue and independent executions never share exposed capture records.
  - _Requirements: R2.3, R7.1–R7.10. Design: D4.4._

## 4. Implement successful-input and selection types

- [x] 4.1. Complete successful-input narrowing and result inference.
  - Implement `Possible<I, P>` and the handler type selection in `internal/types.ts`, preserving outer-union correlations and readonly input fields.
  - Cover literals, primitive checks, structural patterns, fixed tuples, arrays, optional nodes, logical patterns, predicates, and type guards. Keep negative opaque checks conservative. Narrow dense array/tuple elements directly with `Possible`, including when a subpattern accepts `undefined`.
  - Add contextual handler assertions and output-union assertions, including `unknown`, `any`, generic wrappers, widened primitives, and standalone versus fluent calls.
  - Completion: successful handler types are sound approximations without treating predicate assertions as guaranteed coverage.
  - _Requirements: R1.3–R1.4, R6.3, R8.1–R8.5. Design: D5, D6.1._

- [x] 4.2. Complete capture-value types.
  - Implement `Selections<I, P>` from the successful input, with named/anonymous modes, optional `undefined`, and nested array collections.
  - Preserve correlation between selected fields belonging to different outer union alternatives and between compatible union-pattern alternatives. Use declared element types for dense array/tuple element captures.
  - Add exact selected-value/whole-value handler assertions and negative tests for invalid callback usage.
  - Completion: each runtime capture composition from task 3 has corresponding positive and negative type coverage.
  - _Requirements: R7.1–R7.9, R8.1–R8.2. Design: D4.4, D6.1._

## 5. Implement bounded deep coverage

- [x] 5.1. Implement guarded finite-case expansion and its boundary fixtures.
  - Complete the production expansion helpers and fixtures established in task 1.4, adding finite-case cells and optional-presence representation in `internal/coverage.ts` with existing small typelevel helpers where suitable.
  - Expand relevant finite alternatives independently within each original union member and fixed required dense tuple shape. Keep source types separate from internal observation cells (for optional-field absence) and retain this state across branches rather than rebuilding it from the public projection.
  - Bound traversal before level nine and expansion before generating a 65th case. Preserve unresolved cases instead of computing an oversized product first.
  - Add compiler fixtures for depth 7/8/9 and products/unions of 63/64/65 cases, including original unions already over budget and recursive/open/generic inputs.
  - Completion: boundary fixtures compile without uncontrolled instantiation errors, preserve correlations, and never turn a cutoff into an empty type. Stop for user guidance if the existing compiler cannot support the approved bounds.
  - _Requirements: R8.5, R9.1–R9.2, R9.5–R9.6, R11.3. Design: D6.2–D6.3._

- [x] 5.2. Classify finite cases and subtract only guaranteed acceptance.
  - Implement `Always`/`Never`/`Maybe` classification and sequential subtraction for certified literals, primitives, supported structures, captures, and logical combinations.
  - Model optional absence separately. Classify an absent field under `not` as `Never`; invert certified inner classifications only for present values. Keep widened/union primitive values, predicates, `P.type`, negated opaque checks, and unsupported array/tuple cases conservative.
  - Add complete/incomplete nested cross-product tests, fixed dense tuples, outer-union correlations, and optional presence examples. For `["a" | "b", 0 | 1]`, prove that the three dense patterns in D6.2 exhaust the tuple while omitting one fails `exhaustive()`. Pair this with a sparse runtime input whose inherited indices satisfy the declared tuple type, and prove it misses dense branches (throws `NonExhaustiveMatchError` on `run()`/`exhaustive()`, hits `otherwise()`). Include `{ x?: "a" | "b" }` with `{ x: P.not("a") }` and `{ x: "a" }`: reject `exhaustive`, make `run` throw for `{}`, and prove `otherwise` receives it. Pair supported compiler examples with runtime matches.
  - Completion: all combinations permit checked exhaustion, one missing combination rejects it, and no opaque or value-dependent check erases an unproved case.
  - _Requirements: R3.5, R5.5, R6.5, R8.3, R9.1–R9.6. Design: D6.1–D6.2._

- [x] 5.3. Wire remaining-case types into branch and terminal signatures.
  - Update new-module builders so later handlers and `otherwise` use the residual input. Gate `exhaustive` on a proved empty remainder while leaving `run` unchecked.
  - Prove that an explicit wildcard can finish coverage after a depth/product cutoff and that `otherwise` remains available with its correct remaining type.
  - Add never-invoked negative calls for incomplete patterns, guards, negated guards, and oversized shapes in both modes.
  - Completion: no terminal signature bypasses the coverage contract, and uncertainty never prevents an explicit fallback from working.
  - _Requirements: R1.5–R1.6, R8.3, R9.4–R9.7. Design: D5–D6._

## 6. Complete builders and shared terminal execution

- [x] 6.1. Implement immutable value and reusable builders.
  - Finish `match`, `matchType`, `withPattern`, and `when` in `Match/api.ts` using immutable ordered branch arrays and prepared evidence.
  - Register native fluent syntax on the native match type. Keep the generic API's automatic-evidence arguments trailing and explicit overrides available.
  - Add parent-fork, no-work-during-construction, branch-order, standalone/fluent parity, and generic-wrapper tests.
  - Completion: adding branches never changes an earlier builder and does not execute a candidate check or callback.
  - _Requirements: R1.1–R1.3, R2.1–R2.2, R6.1–R6.3. Design: D3–D5._

- [x] 6.2. Implement the common evaluator, terminals, and `isMatching`.
  - Complete `otherwise`, `run`, and checked `exhaustive`, sharing ordered branch evaluation in both modes.
  - Implement data-first `isMatching` with automatic/explicit evidence and an explicit plain `boolean` return, without exposing captures or a type-predicate signature. Retain the early fixtures proving no narrowing in either branch for a union-valued literal and a rejecting guard.
  - Allocate per-execution state, retain original input identity, propagate errors unchanged, and throw the dedicated no-match error without input serialization.
  - Add repeated, recursive/reentrant, first-handler-only, fallback, promise-result, exception, unmatched-value, and capture-isolation tests.
  - Completion: both terminal modes behave identically for equivalent inputs and no state survives into the next call.
  - _Requirements: R1.4–R1.7, R2.2–R2.6, R7.1–R7.3. Design: D4.4–D5, D7._

## 7. Confirm integration before removing the wrapper

- [x] 7.1. Complete root, subpath, and global API fixtures.
  - Export the native modules, constructors, aliases, protocol types, and errors through the planned surface. Register native global names and the global `match` getter.
  - Add root/subpath/global fixtures and verify alias identity for `P`/`Pattern`. Confirm derived cross-module imports remain reachable in emitted JavaScript and declarations.
  - Compile and execute cases beside existing `Maybe` and `Either` fluent destructors, native `String.match`, and a user-defined `match` property to prove the getter does not shadow their behavior. Verify `match(value)` constructs a builder for every such input. Add never-invoked negative fixtures that reject treating the native/user member as a builder getter.
  - Completion: native fluent, standalone, root, and subpath use all compile and execute without prototype patching or changes to ADT destructors.
  - _Requirements: R1.1, R1.8, R6.7, R10.2–R10.3, R11.1. Design: D2–D3, D7–D8._

## 8. Replace the wrapper and document the native contract

- [x] 8.1. Remove pattern's old dependency and finalize compatibility documentation.
  - Replace the old contents of `packages/pattern/src/index.ts` with the native surface if task 7 temporarily used a separate integration entry. Remove all imports/re-exports of `ts-pattern` from this package.
  - Remove only pattern's `ts-pattern` dependency and update the lockfile. Leave codegen's dependency and source unchanged.
  - Add `packages/pattern/README.md` with both modes, every terminal, type patterns/evidence overrides, captures, property/presence/hole rules, deferred execution, immutable-pattern contract, error behavior, coverage limits, and all explicit exclusions.
  - State that tsplus fluent rewriting is required and describe standalone alternatives. Explain that `value.match` is available only when existing members and higher-precedence extensions do not win lookup, and show `match(value)` as the collision-free entry point. Document trusted evidence, the existing Guard limitations, and the lack of full compatibility.
  - Completion: neither emitted declarations nor JavaScript in the native package references `ts-pattern`, and package examples compile against the actual surface.
  - _Requirements: R10.1–R10.6, R11.1. Design: D3, D7–D9._

- [x] 8.2. Run final regression and distribution validation.
  - Make sure that every row in D8 has runtime and compiler coverage, including unsafe-input invalid-pattern cases and zero-test discovery protection.
  - Run `pnpm build`, then `pnpm build-pack && CI=1 pnpm --filter @fncts/pattern test run` in that order. Run separately affected package tests only if integration evidence requires them.
  - Inspect the built package entry, subpath declarations, emitted evidence imports, and global declarations for reachable native exports. Record failures and do not dismiss compiler or no-test errors as passing checks.
  - Completion: the approved API and negative fixtures pass, expected test files execute, and no unrelated package/code/compiler/guard changes are included. Record validation results before marking tasks complete.
  - _Requirements: R1–R11. Design: D8–D9._

## Planning handoff

The checklist records implementation progress. A specification review does not replace validation of the implementation.
