# Tasks: Equality diff rendering and assertion metadata

Status: Draft. Ready for review.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Core `Diff` data model, protocol, and LCS in `packages/base`

- [x] 1.1 Create `packages/base/src/data/Diff/DiffResult/` (matching `ShowDoc` layout)
  - `definition.ts`: define `DiffResultTag`, named variant interfaces (`KeepLine`, `RemoveLine`, `AddLine`, `LineDiffOp`, `KeepValue`, `RemoveValue`, `AddValue`, `ChangeDiff`, `SetDiffOp`, `SequenceDiffOp`, `RecordDiffOp`, `RecordKeyKind`, `RecordDiffEntry`, `IdenticalDiff`, `DifferentDiff`, `LinesDiff`, `SequenceDiff`, `RecordDiff`, `SetDiff`), `DiffResult` (`@@ type fncts.DiffResult`, `@@ companion fncts.DiffResultOps`), `DiffResultOps`, and fluent guards (`@@ fluent fncts.DiffResult isIdentical`, `isDifferent`, `isLines`, `isSequence`, `isRecord`, `isSet`).
  - `constructors.ts`: export static constructors (`@@ static fncts.DiffResultOps identical`, `different`, `lines` with optional `{ readonly escapeBackslashes?: boolean }`, `sequence`, `record`, `set`).
  - `api.ts`: export `hasChanges` (`@@ getter fncts.DiffResult hasChanges`) and `match` (`@@ pipeable fncts.DiffResult match`).
  - `DiffResult.ts`: add barrel with `codegen:start` comment.
  - Keep zero runtime dependencies on `Showable`, `Pure`, collection/ADT modules, or external packages.
  - _Requirements: R1.1, R1.2, R1.7_

- [x] 1.2 Create `packages/base/src/data/Diff/definition.ts`
  - Define `diffSymbol = Symbol.for("fncts.Diffable")`, `Symbol.diff` augmentation on `SymbolConstructor` (`@@ static fncts.builtin.SymbolOps diff`), `DiffContext` (with `diff`, `consumeBudget(cost?: number): boolean`, `remainingBudget(): number`, and `isBudgetExhausted(): boolean`), `Diffable` (`@@ type fncts.Diffable`, `@@ companion fncts.DiffableOps`), `DiffableOps`, `Diff<A>` (`@@ type fncts.Diff`, `@@ companion fncts.DiffOps`), `DiffOps`, `makeDiff` (`@@ static fncts.DiffOps __call`), and `Diff`.
  - Add internal `diffWithContextSymbol = Symbol.for("fncts.Diff.diffWithContext")`, `ContextAwareDiff<A>`, and `runDiffWithContext(diff, expected, actual, context)` so built-in combinators share a single `DiffContext` without changing the public `Diff<A>` interface.
  - Implement getter-safe `getDiffableMethod` (walking prototype descriptors without invoking getters, matching `getShowableMethod`) and `isDiffable` (`@@ static fncts.DiffableOps isDiffable`).
  - Keep zero runtime dependencies on `Showable`, `Pure`, collection/ADT modules, or external packages.
  - _Requirements: R1.3, R1.4, R1.6, R1.7_

- [x] 1.3 Create `packages/base/src/data/Diff/lcs.ts`
  - Export `DEFAULT_MAX_LCS_MATRIX = 250_000`, `DEFAULT_MAX_DIFF_BUDGET = 250_000`, and `DiffBudget`.
  - Implement zero-dependency `diffSequence<A>(expected, actual, equals, maxMatrixSize = 250_000, budget?)` that trims common prefix and suffix first — explicitly calling `budget?.consumeBudget(1)` before EVERY prefix and suffix `equals(...)` call and stopping immediately if `consumeBudget(1)` returns `false` or `budget?.isBudgetExhausted()` becomes `true` — to obtain trimmed lengths `N'` and `M'`.
  - Admit the DP matrix iff `N' * M' <= maxMatrixSize` AND the read-only check `budget.remainingBudget() >= N' * M'` succeeds (do NOT reserve `N' * M'` upfront).
  - Charge `budget.consumeBudget(1)` per DP cell and abort immediately to linear remove-then-add hunks (never treating exhaustion as `equals === false`, keeping only already-confirmed prefix/suffix items as `Keep`) if exhaustion occurs mid-matrix.
  - Guarantee minimal output only when `N' * M' <= maxMatrixSize` and comparison completes without exhaustion.
  - _Requirements: R1.6, R2.1, R2.2_

## 2. Structural `Diff.unknown`, combinators, `ShowDoc` renderer, barrels, and tests in `packages/base`

- [x] 2.1 Create `packages/base/src/data/Diff/api.ts`
  - Implement `make`, `unknown` (with cycle-tracking `DiffContext`, shared `DEFAULT_MAX_DIFF_BUDGET = 250_000` overridable via `maxBudget`, and internal `DEFAULT_MAX_DIFF_DEPTH = 100` overridable via `maxDepth`), `string`, `array`, `iterable`, `struct`, `map`, and `set` annotated `@@ static fncts.DiffOps`, plus `contramap` annotated `@@ pipeable fncts.Diff contramap`.
  - Return `DiffResult.different(expected, actual)` immediately when recursion depth reaches `maxDepth` so deeply nested cyclic chains never overflow the JS call stack.
  - Export reusable context-aware helpers `diffIterableWithContext`, `diffMapEntriesWithContext`, and `diffSetEntriesWithContext` for `Diffable` implementations.
  - Attach `[diffWithContextSymbol]` on every built-in combinator and invoke child diffs through `runDiffWithContext(childDiff, a, b, context)` so explicit compositions (such as `Diff.array(Diff.array())`) share one `DiffContext` and budget; public `diff(expected, actual)` creates a root `DiffContext` and delegates to `[diffWithContextSymbol]`.
  - Charge recursive element, entry, and key comparisons against `context.consumeBudget` and pass `context` as `DiffBudget` to `diffSequence`; once `isBudgetExhausted()` becomes `true`, abort further recursive diffing/matching immediately and return `DiffResult.different(expected, actual)` or linear remove-then-add replacements.
  - Handle dispatch order in `Diff.unknown` using standard JS types and `[Symbol.diff]` only: `Object.is`, `getDiffableMethod(expected)`, multi-line strings, JS `Array`, JS `Map` (`keyKind: "value"`), JS `Set`, plain JS objects (`keyKind: "property"`), and `Different` fallback. Do NOT import or special-case `Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, or `Either` inside `packages/base/src/data/Diff/`.
  - In `Diff.array`, `Diff.iterable`, and `diffIterableWithContext`, match elements using `(a, b) => !hasChanges(runDiffWithContext(elementDiff, a, b, context))` when `elementDiff` is supplied (never `Equatable.deepEquals`), and `(a, b) => Object.is(a, b) || !hasChanges(context.diff(a, b))` otherwise; pair adjacent `Remove`/`Add` elements with the same diff.
  - In `Diff.map` and `diffMapEntriesWithContext`, keep original key values until rendering, match by `SameValueZero` (JS `Map`), custom `keyEquals` (for callers like `HashMap[Symbol.diff]`), or `!hasChanges(runDiffWithContext(keyDiff, ek, ak, context))` (custom `keyDiff`), match each actual entry at most once, and ignore entry order.
  - Normalize any composed `Sequence`, `Record`, `Set`, or `Lines` result where `!hasChanges(result)` to `DiffResult.identical(expected)`.
  - _Requirements: R1.5, R1.6, R2.3, R2.4, R2.5, R2.7, R2.8, R2.9, R2.11_

- [x] 2.2 Create `packages/base/src/data/Diff/render.ts`
  - Implement `render(options?: DiffRenderOptions): (self: DiffResult) => ShowComputation` (`@@ pipeable fncts.DiffResult render`) and `renderDiffResult(result, options?)` with default `contextLines = 3`.
  - Reuse `Showable`'s state-threaded container helpers (`withConfig`, `Pure.getsPure`, `Pure.put`, `Pure.update`, `formatBlock` semantics from `packages/base/src/data/Showable/formatter.ts`) to enforce `config.depth` on `Record`, `Sequence`, and `Set` containers (emitting `[label ?? "Object" | "Array" | "Set"]` styled `"special"` when exceeded).
  - Enforce `limit = Math.max(0, config.maxArrayLength)` on visible entries/lines after context collapsing by allocating slots to changed entries (`Remove`, `Add`, `Change`) first and only filling remaining slots with context entries (`Keep`, collapse notices) adjacent to selected changes, appending a `"dim"` trailer using singular/plural forms (`... 1 more item` / `... N more items`, `... 1 more entry` / `... N more entries`, or `... 1 more line` / `... N more lines`, never literal `item(s)`).
  - Format `RecordDiffEntry` with `keyKind: "value"` via `formatValue(entry.key)` using the caller's `ShowConfig`.
  - Escape C0/C1 control characters (`[\x00-\x1f\x7f-\x9f]`) in every `DiffResult.Lines` `LineDiffOp.line` using `escapeFn` from `packages/base/src/data/Showable/util.ts` before building `ShowDoc` nodes so terminal escape codes like `\u001b[2J` cannot clear or recolor output; when `escapeBackslashes !== false` (raw string diffs), also escape literal backslashes (`\` -> `\\`), and when `escapeBackslashes === false` (already-formatted `Showable` fallback), leave backslashes unescaped to avoid double-escaping.
  - Use `"success"` for `- ` (expected/removed), `"error"` for `+ ` (actual/added), and `"dim"` for collapse/truncation notices.
  - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7_

- [x] 2.3 Add barrel and exports in `packages/base`
  - Create `packages/base/src/data/Diff.ts` with `codegen:start` barrel comment.
  - Update `packages/base/src/data.ts` (type-barrel) to include `./data/Diff.js`.
  - Update `packages/base/src/global.ts` to expose `Diff`, `Diffable`, and `DiffResult` alongside `Eq` and `Equatable`.
  - Run `pnpm --filter @fncts/base lint -- --fix` to regenerate barrels and format.
  - _Requirements: R1.1, R1.3, R2.7, R3.1_

- [x] 2.4 Implement `[Symbol.diff]` (`Diffable`) on core `fncts` data types
  - Import helpers directly from the collection-independent leaf modules (`@fncts/base/data/Diff/definition`, `@fncts/base/data/Diff/DiffResult/definition`, `@fncts/base/data/Diff/DiffResult/constructors`, `@fncts/base/data/Diff/DiffResult/api`, `@fncts/base/data/Diff/api`) and NEVER from the `@fncts/base/data/Diff` barrel (which re-exports `Diff/render` -> `Showable`/`Pure` -> `Conc`).
  - `packages/base/src/data/Maybe/definition.ts`: implement `[Symbol.diff]` on `Just` and `Nothing`.
  - `packages/base/src/data/Either/definition.ts`: implement `[Symbol.diff]` on `Left` and `Right`.
  - `packages/base/src/collection/immutable/Conc/definition.ts`: implement `[Symbol.diff]` using `diffIterableWithContext`.
  - `packages/base/src/collection/immutable/List/definition.ts`: implement `[Symbol.diff]` on `Cons` and `Nil` using `diffIterableWithContext`.
  - `packages/base/src/collection/immutable/Vector/definition.ts`: implement `[Symbol.diff]` using `diffIterableWithContext`.
  - `packages/base/src/collection/immutable/HashMap/definition.ts`: implement `[Symbol.diff]` using `diffMapEntriesWithContext` with `keyEquals: (ek, ak) => this.config.equals(ak)(ek)` from `this.config: HashEq<K>` and `keyKind: "value"`.
  - `packages/base/src/collection/immutable/HashSet/definition.ts`: implement `[Symbol.diff]` using `diffSetEntriesWithContext` with `equals: (a, b) => this.config.equals(b)(a)` from `this.config: HashEq<A>`.
  - _Requirements: R1.7, R2.6, R2.10_

- [x] 2.5 Create `packages/base/test/data/Diff.test.ts`
  - Test primitives (`NaN`, `-0` vs `+0`), single-line and multi-line strings, JS arrays, plain objects, JS `Map`, and JS `Set`.
  - Test `Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, and `Either` via `Diff.unknown` and assert `isDiffable(value) === true` for each so they dispatch through `[Symbol.diff]`.
  - Test custom case-insensitive `HashEq<string>` for `HashSet` (`"A"` vs `"a"` produces `Identical`; `"A", "B"` vs `"a", "C"` keeps `"A"` and diffs `"B"` -> `"C"`) and `HashMap` (keys `"A"` and `"a"` match and diff their values).
  - Test custom element `Diff<A>` composed inside `Diff.array` where custom diff and `Equatable.deepEquals` disagree (case-insensitive `Diff<string>` on `["A", "B"]` vs `["a", "b"]` and `["A", "C"]` vs `["a", "b"]`).
  - Test `Map` with colliding formatted object key displays, reordered entries producing `Identical`, and custom `keyDiff` matching each actual entry at most once.
  - Test combinators (`make`, `struct`, `array`, `iterable`, `map`, `set`, `string`, `contramap`), unchanged structural normalization to `Identical`, `[Symbol.diff]` precedence and getter safety, and cycle/depth termination (including two distinct 20,000-deep cyclic object chains and an explicit small `maxDepth` test).
  - Test trimmed-length LCS cutoff boundaries and shared budget: prefix/suffix trimming charging every `equals` call (100 equal numbers with `maxBudget: 5` invokes `equals` at most 5 times), 1,000-item sequences differing at 1 element (`N' * M' = 1`), `500 * 500 = 250_000` (DP), `500 * 501 = 250_500` (fallback keeping prefix/suffix), mid-matrix exhaustion on reordered separately allocated objects aborting cleanly to remove-then-add hunks (never treating exhaustion as inequality), nested 400×400 disjoint arrays terminating quickly via both `Diff.unknown` and explicit `Diff.array(Diff.array())`, and an explicit small `maxBudget` test on composed `Diff.array(Diff.array())` and `Diff.array(Diff.struct(...))`.
  - Test `renderDiffResult` with `colors: false`/`true`, control-character escaping on multiline strings containing `\u001b[2J` (no raw `\u001b` when `colors: false`), raw-string backslash distinction (`"x".repeat(81) + "\u001b"` vs `"x".repeat(81) + "\\x1B"` render distinct lines while `escapeBackslashes: false` avoids double-escaping already-formatted backslashes), `contextLines` collapsing, `depth: 1` container truncation on nested primitive-leaf `Record` diff, `maxArrayLength` truncation on a large primitive `Sequence` diff, `maxArrayLength: 1` (and `2`) with retained unchanged context before the only change still displaying the change, and `keyKind: "value"` formatting under caller `ShowConfig`.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R2.1, R2.2, R2.3, R2.4, R2.5, R2.6, R2.7, R2.8, R2.9, R2.10, R2.11, R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7_

## 2b. Refactor `Diffable` and `Diff` to use `Pure` in `packages/base`

- [x] 2.6 Extract leaf `Pure` primitives into `packages/base/src/control/Pure/core.ts`
  - Move `succeedNow`, `succeed`, `defer`, `flatMap`, `map`, `zipLeft`, `zipRight`, `cross`, `crossWith`, `get`, `gets`, `getsPure`, `modify`, `put`, `update`, `unit`, `environment`, `environmentWith`, `environmentWithPure`, and `provideEnvironment` from `packages/base/src/control/Pure/api.ts` into `packages/base/src/control/Pure/core.ts`.
  - Keep zero runtime imports of `Conc`, `Either`, `Maybe`, `HashMap`, `Environment`, `Cause`, or `Exit` in `Pure/core.ts`.
  - Regenerate `packages/base/src/control/Pure.ts` barrel so all public `Pure` exports and `tsplus` extensions stay unchanged.
  - _Requirements: R1.7_

- [x] 2.7 Create `packages/base/src/data/Diff/env.ts` and update `packages/base/src/data/Diff/definition.ts`
  - In `Diff/env.ts`, define `DEFAULT_MAX_DIFF_BUDGET`, `DEFAULT_MAX_DIFF_DEPTH`, `DEFAULT_MAX_LCS_MATRIX`, `DiffOptions`, `DiffConfig` (with `runStep`), `DiffConfigTag = new Tag<DiffConfig>("fncts.Diff.DiffConfig")`, `DiffStackEntry`, `DiffState`, `PDiffComputation<A>`, `DiffComputation`, `initialDiffState`, `readDiffConfig` (iterating `env.map` via `Symbol.iterator` matching `curTag === DiffConfigTag || curTag.id === DiffConfigTag.id` and throwing `new Error("DiffConfig not found in Environment")` if absent, using `import type { Environment }` with zero runtime imports of `Environment/api.ts`, `HashMap`, or `Maybe`), `getConfig`, `withConfig`, `getState`, `consumeBudget`, `remainingBudget`, and `isBudgetExhausted`.
  - In `Diff/definition.ts`, update `Diffable` to `[diffSymbol](actual: unknown): DiffComputation`, `Diff<A>` to `readonly diff: (expected: A, actual: A) => DiffComputation`, and `getDiffableMethod` accordingly; delete `DiffContext`, `diffWithContextSymbol`, `ContextAwareDiff`, and `runDiffWithContext`.
  - _Requirements: R1.3, R1.4, R1.5, R1.6, R1.7_

- [x] 2.8 Refactor `packages/base/src/data/Diff/lcs.ts` and `packages/base/src/data/Diff/api.ts` onto `Pure`, and create `packages/base/src/data/Diff/run.ts`
  - In `Diff/lcs.ts`, remove `DiffBudget` and update `diffSequence` to accept `equals: (a: A, b: A) => PDiffComputation<boolean>` and return `PDiffComputation<ReadonlyArray<DiffOp<A>>>`, stepping inner `equals` calls via `config.runStep` while preserving prefix/suffix budget charging, read-only DP admission, and immediate mid-matrix abort.
  - In `Diff/api.ts`, make `Diff.unknown` a `Diff<unknown>` instance, rewrite `make` (wrapped in `withGuard` so custom diffs obey `maxBudget`, `maxDepth`, and cycle detection), `string`, `array`, `iterable`, `struct`, `map`, `set`, `contramap`, `diffIterable` (returning `sequence(label, open, close, edits)` directly if budget exhausts mid-pairing instead of re-running `diffSequence`), `diffMapEntries`, and `diffSetEntries` on `DiffComputation` with shared `withGuard` and a `runChild` helper that short-circuits to `different(a, b)` when `state.remainingBudget < 0`, importing `Pure` primitives directly from `@fncts/base/control/Pure/core` (zero imports of `Pure/runtime.ts`, `Environment`, `Showable`, or `fncts` collections).
  - Create `packages/base/src/data/Diff/run.ts` exporting `resolveDiffConfig` (populating `runStep` with a `PureTag.SucceedNow` fast path before falling back to `.provideEnvironment(env).unsafeRun(state)`), fluent `run` (`@@ fluent fncts.Diff run`: `run<A>(self: Diff<A>, expected: A, actual: A, options?: Partial<DiffOptions>): DiffResult`), and `runDiffComputation`.
  - Regenerate `packages/base/src/data/Diff.ts` barrel via `pnpm --filter @fncts/base lint -- --fix`.
  - _Requirements: R1.3, R1.5, R1.6, R1.7, R2.1, R2.2, R2.3, R2.4, R2.5, R2.7, R2.8, R2.9, R2.11_

- [x] 2.9 Update `[Symbol.diff]` in core `fncts` types to return `DiffComputation`
  - Update `Maybe/definition.ts`, `Either/definition.ts`, `Conc/definition.ts`, `List/definition.ts`, `Vector/definition.ts`, `HashMap/definition.ts`, and `HashSet/definition.ts` to implement `[Symbol.diff](actual: unknown): DiffComputation`.
  - Import only from leaf modules (`@fncts/base/control/Pure/core`, `@fncts/base/data/Diff/env`, `@fncts/base/data/Diff/DiffResult/constructors`, `@fncts/base/data/Diff/api`) and never from `@fncts/base/data/Diff` barrel, `@fncts/base/data/Diff/run`, or `Pure/api.ts`.
  - _Requirements: R1.7, R2.6, R2.10_

- [x] 2.10 Update `packages/base/test/data/Diff.test.ts` and verify `@fncts/base`
  - Migrate test call sites to `Diff.unknown.run(...)`, `diff.run(...)`, `Diff.make` returning `DiffComputation`, and `diffSequence` executed through `runDiffComputation`.
  - Verify `pnpm build`, `pnpm --filter @fncts/base circular`, the emitted ESM dependency graph under `packages/base/build/esm`, and `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`.
  - _Requirements: R1.3, R1.6, R1.7, R2.1, R2.2, R2.3, R2.4, R2.5, R2.6, R7.1, R7.2, R7.3_

## 3. Structural `AssertionMeta` and `Assertion.equality` in `packages/test`

- [x] 3.1 Create `packages/test/src/data/AssertionMeta.ts` and update `packages/test/src/data.ts`
  - Define `AssertionMetaTag`, `EqualityMeta`, `NegationMeta`, `LabelMeta`, `CombinatorMeta`, `AssertionMeta` (`@@ type fncts.test.data.AssertionMeta`, `@@ companion fncts.test.data.AssertionMetaOps`), `AssertionMetaOps`, static constructors (`@@ static fncts.test.data.AssertionMetaOps equality`, `negation`, `label`, `combinator`), fluent guards (`@@ fluent fncts.test.data.AssertionMeta isEquality`, `isNegation`, `isLabel`, `isCombinator`), and `match` (`@@ pipeable fncts.test.data.AssertionMeta match`).
  - Use `import type` only so `packages/test/src/data/*` introduces no runtime cycles.
  - Regenerate `packages/test/src/data.ts` barrel.
  - _Requirements: R4.1_

- [x] 3.2 Add optional `meta?: AssertionMeta` to `AssertionIO` and `Assertion`
  - `packages/test/src/control/AssertionIO/definition.ts`: add optional `readonly meta?: AssertionMeta` constructor parameter.
  - `packages/test/src/control/AssertionIO/api.ts`: attach `AssertionMeta.combinator` in `and`/`or`, `AssertionMeta.label` in `label`, and accept optional `meta` in `assertionDirect`.
  - `packages/test/src/control/Assertion/definition.ts`: forward optional `readonly meta?: AssertionMeta` to `super(...)`.
  - _Requirements: R4.2, R4.5, R4.8_

- [x] 3.3 Add `Assertion.equality` and attach metadata in `packages/test/src/control/Assertion/api.ts`
  - Accept optional `meta?: AssertionMeta` on `assertion` (`Assertion.make`) and `assertionDirect` (`Assertion.direct`).
  - Implement `Assertion.equality<A>(name, expected, run, diff?: Diff<A>): Assertion<A>`.
  - Update `strictEqualTo`, `deepEqualTo` (with optional `diff?: Diff<A>`), and `equals` (with optional `diff?: Diff<A>`) to use `Assertion.equality`.
  - Attach `AssertionMeta.negation` in `not`, `AssertionMeta.label` in `label`, and `AssertionMeta.combinator` in `and`/`or`.
  - _Requirements: R4.3, R4.4, R4.5_

- [x] 3.4 Preserve nested assertions in `packages/test/src/data/AssertionValue/api.ts` (`isSameAssertionAs`)
  - Update `isSameAssertionAs` to use exact assertion-instance identity (`self.assertion.value === that.assertion.value`) for traversal termination and deduplication in `traverseResultLoop` so arbitrarily nested identically rendered wrappers never stop traversal before reaching inner equality metadata.
  - _Requirements: R4.7_

## 4. Equality diff orchestration and name-independent formatters in `packages/test`

- [x] 4.1 Create `packages/test/src/control/TestRenderer/diff.ts` and update `packages/test/src/control/TestRenderer.ts`
  - Export `LONG_STRING_DIFF_THRESHOLD = 80`, `isCompactPrimitive(value)`, and implement `formatEqualityAssertion(expected, actual, isNegated, diff, options?)`.
  - Handle `isNegated` (`Expected not:` / `Actual:` without diff) and `showDiff: false` (`Expected:` / `Actual:` without diff).
  - Run layered dispatch (`meta.diff.run(expected, actual)` -> `Diff.unknown.run(expected, actual)` which dispatches `[Symbol.diff]` -> `Showable` line-diff fallback with `compact: false`).
  - Handle `!rawResult.hasChanges` by comparing `colors: false` formatted strings (identical-serialization dim hint vs no-differences-reported dim note).
  - For `rawResult.hasChanges === true`: check `isCompactPrimitive(expected) && isCompactPrimitive(actual)` across ALL variants (including custom `Lines` results) to render compact `Expected:` / `Actual:`; let changed structural results (`Lines`, `Sequence`, `Record`, `Set`) take precedence over equal truncated formatted displays (no short-circuiting on truncated `formattedExpected === formattedActual`); for `Different`, diff raw differing strings (`typeof expected === "string" && typeof actual === "string" && expected !== actual`) BEFORE `Showable` truncation (with default `escapeBackslashes: true` so `"x".repeat(100) + "a"` vs `"x".repeat(100) + "b"` and `"x".repeat(81) + "\u001b"` vs `"x".repeat(81) + "\\x1B"` render distinct unified diffs), and for non-string `Different` check identical serialization first, then compact primitives, then unified `DiffResult.lines(ops, { escapeBackslashes: false })` fallback.
  - Regenerate `packages/test/src/control/TestRenderer.ts` barrel.
  - _Requirements: R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R5.7, R6.3_

- [x] 4.2 Thread `showDiff` and `diffContextLines` through `packages/test/src/control/TestRenderer/ConsoleRenderer.ts`
  - Add optional `readonly showDiff?: boolean` and `readonly diffContextLines?: number` to `TestRendererConfig`.
  - Strip them from `baseOptions` passed to `resolveShowConfig` and pass `{ showDiff, diffContextLines }` to `createTestFormatters`.
  - _Requirements: R6.1, R6.2_

- [x] 4.3 Refactor `packages/test/src/control/TestRenderer/formatters.ts` to dispatch on `AssertionMeta`
  - Remove `EQUALITY_ASSERTIONS` and `BOOLEAN_COMBINATORS` constants.
  - Replace name/operator checks in `equalityAssertionFormatter`, `labelAssertionFormatter`, `negationAssertionFormatter`, and `booleanCombinatorFormatter` with `AssertionMetaTag` checks.
  - Delegate positive/negated equality rendering to `formatEqualityAssertion`.
  - Keep `Assertion.rec` chain unwrapping, effective negation tracking, and `AssertionFormatInput` fallback intact.
  - _Requirements: R4.6, R4.8, R5.1, R5.2, R5.8_

## 5. Tests and validation

- [x] 5.1 Update and expand `packages/test/test/renderer.test.ts`
  - Update structured object equality expectations to assert unified diff output (`- Expected`, `+ Actual`, `-`/`+` lines).
  - Add tests for arbitrary-name `Assertion.equality` without formatter registration, explicit `Diff<A>` precedence, `[Symbol.diff]` precedence, custom `Showable` line-diff fallback, single-line non-primitive `Different` values (`new Date(0)` vs `new Date(1)` rendering unified diff), long-string threshold boundaries (lengths 79 compact, 80 compact, 81 unified diff), container `depth: 1` truncation on primitive-leaf `Record` diffs, `maxArrayLength` truncation on large primitive `Sequence` diffs, and `maxArrayLength: 1` with retained unchanged context before the only change still showing the changed entry.
  - Add tests for `[0, 1]` vs `[0, 2]` with `maxArrayLength: 1` (renders real diff rather than identical-serialization hint), `"x".repeat(100) + "a"` vs `"x".repeat(100) + "b"` with default `maxStringLength: 100` (renders unified diff rather than identical-serialization hint), multiline strings containing `\u001b[2J` with `colors: false` (no raw `\u001b`), `"x".repeat(81) + "\u001b"` vs `"x".repeat(81) + "\\x1B"` (visibly distinct diff lines) plus `Showable` fallback containing backslashes (no double-escaping), three nested identically rendered `Assertion.rec("same", [RenderParam(2)], ..., (n) => Just(n))` wrappers around `Assertion.equality("same", 2, predicate)` preserving inner equality metadata through `traverseResult`, custom `Diff<string>` returning changed `Lines` for `"foo"` vs `"bar"` (renders compact `Expected:` / `Actual:`), and failed `strictEqualTo` on two distinct 20,000-deep cyclic object chains (no stack overflow).
  - Add tests for identical-serialization hint (`strictEqualTo({ a: 1 })` vs `{ a: 1 }`) AND no-differences-reported note (custom `Diff<string>` returning `Identical` on `"FOO"` vs `"foo"`, and custom `Diff` returning an all-`Keep` `Record` on visibly different objects).
  - Add tests for `showDiff: false`, `diffContextLines`, negated equality, nested `isJust`/`every`/`label`/`&&`/`||` diff indentation, and non-Node safety (`globalThis.process = undefined`).
  - Leave untracked `packages/test/test/renderer-demo.test.ts` untouched.
  - _Requirements: R3.3, R3.4, R3.7, R4.3, R4.6, R4.7, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R5.7, R5.8, R6.1, R6.2, R6.3_

- [x] 5.2 Run validation suite
  - Run `pnpm build`.
  - Run `pnpm --filter @fncts/base circular && pnpm --filter @fncts/test circular`.
  - Check the compiler-generated ESM dependency graph under `packages/base/build/esm` for cycles (ensuring `tsplus` rewrites do not route core definitions through the `@fncts/base/data/Diff` barrel).
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run && CI=1 pnpm --filter @fncts/test test run`.
  - _Requirements: R7.1, R7.2, R7.3_
