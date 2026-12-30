# Requirements: Equality diff rendering and assertion metadata

Status: Draft. Ready for review.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).

## Goal and scope

Add data-driven equality diff rendering to the test renderer in `@fncts/test`, introduce a reusable `Diff` typeclass and `DiffResult` data type in `@fncts/base`, and remove hardcoded assertion names and combinator operators from the test renderer.

In scope:

- Add a `Diff<A>` typeclass, a `Diffable` symbol protocol (`Symbol.diff`), a `Pure`-based `DiffComputation` (`Pure<never, DiffState, DiffState, DiffConfig, never, DiffResult>`), and a `DiffResult` algebraic data type in `packages/base/src/data/Diff/` with zero external runtime dependencies.
- Extract core `Pure` constructors and state/environment primitives into `packages/base/src/control/Pure/core.ts` so core data types (`Conc`, `Either`, `Maybe`) can construct `Pure` computations without circular imports.
- Implement a bounded zero-dependency LCS/Myers sequence and line diff algorithm (`diffSequence` returning `PDiffComputation`), standard JavaScript structural diff rules in `Diff.unknown` (a `Diff<unknown>` instance with zero knowledge of `fncts` library types), reusable `Pure` helpers (`diffIterable`, `diffMapEntries`, `diffSetEntries`), combinators (`Diff.make`, `Diff.struct`, `Diff.array`, `Diff.iterable`, `Diff.map`, `Diff.set`, `Diff.string`, `Diff.contramap`), execution runners (`diff.run`, `runDiffComputation`), and a `ShowDoc` renderer (`renderDiffResult`) in `@fncts/base`.
- Implement `[Symbol.diff]` (`Diffable`) directly on core `fncts` data types (`Maybe`, `Either`, `Conc`, `List`, `Vector`, `HashMap`, `HashSet`) in their own `definition.ts` files so they participate through the protocol rather than hardcoded checks in `Diff.unknown`.
- Add a structural `AssertionMeta` tagged union (`Equality`, `Negation`, `Label`, `Combinator`) in `packages/test/src/data/AssertionMeta.ts`, attach optional `meta?: AssertionMeta` to `AssertionIO` and `Assertion`, and add `Assertion.equality(name, expected, run, diff?)`.
- Refactor `packages/test/src/control/TestRenderer/formatters.ts` to dispatch on `AssertionMeta` instead of hardcoded assertion names (`deepEqualTo`, `strictEqualTo`, `equals`, `not`) and combinator operators (`&&`, `||`, `:`).
- Implement layered equality diff rendering in `packages/test/src/control/TestRenderer/diff.ts` (`AssertionMeta.Equality.diff` -> `Symbol.diff` -> built-in structural `Diff.unknown` -> `Showable` line-diff fallback with `compact: false`), with compact `Expected:` / `Actual:` blocks for short single-line primitives, `Expected not:` / `Actual:` for negated equality, unified `- Expected` (green) / `+ Actual` (red) diffs with context lines for structured/multi-line values and differing strings, and an identical-serialization hint when unequal values serialize identically.
- Add optional `showDiff?: boolean` and `diffContextLines?: number` fields to `TestRendererConfig`.
- Add unit tests in `packages/base/test/data/Diff.test.ts` and update/add tests in `packages/test/test/renderer.test.ts`.

Out of scope:

- Adding external runtime diff dependencies to `@fncts/base` or `@fncts/test`.
- Adding `tsplus` `@@ derive fncts.Diff` compile-time derivation (deferred to a separate change; it can be added later without breaking the `Diff<A>` interface).
- Modifying the untracked local file `packages/test/test/renderer-demo.test.ts`.
- Changing non-equality assertions such as `containsString` or `approximatelyEquals`.
- Changing how Vitest wraps errors in `packages/test/src/vitest.ts`.

## Terms and users

- A test author writes tests with `assert`, `assertIO`, `Assertion.*`, and `@fncts/test/vitest`, and reads failure diffs in test output.
- A library consumer defines custom equality assertions with `Assertion.equality`, passes explicit `Diff<A>` instances, or implements `[Symbol.diff]` on custom types without modifying renderer internals.
- A package maintainer maintains `Diff` in `@fncts/base`, assertion metadata and renderer formatters in `@fncts/test`, barrel files, circular-dependency cleanliness, and test suites.
- `Diff<A>` is the typeclass interface in `@fncts/base` providing `diff(expected: A, actual: A): DiffComputation` (executable via fluent `diff.run(expected, actual, options?): DiffResult`).
- `DiffComputation` is `Pure<never, DiffState, DiffState, DiffConfig, never, DiffResult>`, reading `DiffConfig` from `Environment<DiffConfig>` and threading immutable `DiffState` (remaining comparison budget and active cycle stack).
- `Diffable` is the symbol protocol (`Symbol.diff`, backed by `Symbol.for("fncts.Diffable")`) implemented by values that produce custom `DiffComputation` values via `[Symbol.diff](actual: unknown): DiffComputation`.
- `DiffResult` is the tagged union ADT representing structured differences (`Identical`, `Different`, `Lines`, `Sequence`, `Record`, `Set`).
- `AssertionMeta` is the tagged union attached to `AssertionIO` and `Assertion` (`Equality`, `Negation`, `Label`, `Combinator`) so the renderer does not inspect assertion names or operators.
- `ShowDoc` is the formatted document AST in `packages/base/src/data/Showable/ShowDoc` rendered through `ShowConfig`.

## Compatibility

- All existing `Assertion`, `AssertionIO`, `deepEqualTo`, `strictEqualTo`, and `equals` call sites remain source-compatible because `meta` and `diff` parameters are optional.
- Positive equality failures on short single-line primitives (such as `1` vs `2` or `"foo"` vs `"bar"`) and negated equality failures keep their existing `Expected:` / `Expected not:` / `Actual:` output.
- Positive equality failures on structured values (such as `{ a: 1 }` vs `{ a: 2 }`) change from separate `Expected:` and `Actual:` blocks to unified `- Expected` and `+ Actual` diff output unless `showDiff: false` is set in `TestRendererConfig`.
- `packages/base/src/data/Diff/` is strictly additive to `@fncts/base` and does not alter `Eq`, `Equatable`, or `Showable` behavior.

## R1. `Diff<A>` typeclass, `Diffable` protocol, and `DiffResult` ADT in `@fncts/base`

As a package maintainer, I want a reusable `Diff<A>` typeclass, `Diffable` symbol protocol, and `DiffResult` ADT in `@fncts/base` so that core data structures can define diffs directly and both `@fncts/test` and other packages can reuse them.

### Acceptance criteria

1. WHEN `packages/base/src/data/Diff/DiffResult/` (`definition.ts`, `constructors.ts`, `api.ts`, and barrel `DiffResult.ts`) is imported, THEN it SHALL follow the `ShowDoc` `tsplus` layout: `DiffResultTag`, named variant interfaces (`KeepLine`, `RemoveLine`, `AddLine`, `LineDiffOp`, `KeepValue`, `RemoveValue`, `AddValue`, `ChangeDiff`, `SetDiffOp`, `SequenceDiffOp`, `RecordDiffOp`, `RecordKeyKind`, `RecordDiffEntry`, `IdenticalDiff`, `DifferentDiff`, `LinesDiff`, `SequenceDiff`, `RecordDiff`, `SetDiff`), `DiffResult` (`@@ type fncts.DiffResult`, `@@ companion fncts.DiffResultOps`), `DiffResultOps`, static constructors (`@@ static fncts.DiffResultOps identical`, `different`, `lines`, `sequence`, `record`, `set`), fluent guards (`@@ fluent fncts.DiffResult isIdentical`, `isDifferent`, `isLines`, `isSequence`, `isRecord`, `isSet`), `hasChanges` (`@@ getter fncts.DiffResult hasChanges`), and `match` (`@@ pipeable fncts.DiffResult match`).
2. WHEN `hasChanges(result)` (or `result.hasChanges`) is evaluated, THEN it SHALL return `false` for `Identical`, `true` for `Different`, `ops.some(op => op._tag !== "Keep")` for `Lines` and `Set`, `ops.some(op => op._tag === "Remove" || op._tag === "Add" || (op._tag === "Change" && hasChanges(op.diff)))` for `Sequence`, and `entries.some(e => e.op._tag === "Remove" || e.op._tag === "Add" || (e.op._tag === "Change" && hasChanges(e.op.diff)))` for `Record`.
3. WHEN `packages/base/src/data/Diff/env.ts` and `packages/base/src/data/Diff/definition.ts` are imported, THEN:
   - `env.ts` SHALL export `DiffOptions`, `DiffConfig` (extending `DiffOptions` with `runStep`), `DiffConfigTag: Tag<DiffConfig>`, `DiffStackEntry`, `DiffState` (`{ readonly remainingBudget: number; readonly stack: ReadonlyArray<DiffStackEntry> }`), `PDiffComputation<A> = Pure<never, DiffState, DiffState, DiffConfig, never, A>`, `DiffComputation = PDiffComputation<DiffResult>`, `initialDiffState`, `getConfig`, `withConfig`, `getState`, `consumeBudget`, `remainingBudget`, and `isBudgetExhausted`. `env.ts` SHALL read `DiffConfigTag` from `Environment<DiffConfig>` without a runtime import of `Environment/api.ts`, `HashMap`, or `Maybe`.
   - `definition.ts` SHALL export `Diff<A>` (`@@ type fncts.Diff`, `@@ companion fncts.DiffOps`, `{ readonly diff: (expected: A, actual: A) => DiffComputation }`), `DiffOps`, `Diff`, `makeDiff` (`@@ static fncts.DiffOps __call`), `diffSymbol = Symbol.for("fncts.Diffable")`, `Symbol.diff` augmentation on `SymbolConstructor` (`@@ static fncts.builtin.SymbolOps diff`), `Diffable` (`@@ type fncts.Diffable`, `@@ companion fncts.DiffableOps`, `{ [diffSymbol](actual: unknown): DiffComputation }`), `DiffableOps`, `getDiffableMethod`, and `isDiffable` (`@@ static fncts.DiffableOps isDiffable`).
   - `run.ts` SHALL export `resolveDiffConfig`, fluent `run` (`@@ fluent fncts.Diff run`: `run<A>(self: Diff<A>, expected: A, actual: A, options?: Partial<DiffOptions>): DiffResult`), and `runDiffComputation(computation: DiffComputation, options?: Partial<DiffOptions>): DiffResult`.
4. WHEN `getDiffableMethod` inspects an object, THEN it SHALL walk the prototype chain using `Object.getOwnPropertyDescriptor` and return the `[diffSymbol]` method only if it is a function-valued data property, without invoking getters (matching `getShowableMethod` in `packages/base/src/data/Showable/definition.ts`).
5. WHEN a `DiffComputation` encounters a pair of objects with the same comparator that is already active on `DiffState.stack`, THEN it SHALL terminate recursion without overflowing the call stack and return a deterministic `DiffResult`.
6. WHEN a top-level diff runs via `diff.run(...)` or `runDiffComputation(...)`, THEN `DiffConfig` and `DiffState` SHALL enforce both a single shared comparison-work budget (`DEFAULT_MAX_DIFF_BUDGET = 250_000`, overridable via `options.maxBudget`) AND an internal traversal-depth limit (`DEFAULT_MAX_DIFF_DEPTH = 100`, overridable via `options.maxDepth`) across all nested recursive diffs, sequences, and maps. When `state.stack.length >= config.maxDepth`, recursion SHALL stop immediately and return `DiffResult.different(expected, actual)` so deeply nested cyclic chains never overflow the JS call stack. Because `Diff<A>.diff` and `[Symbol.diff]` both return `DiffComputation`, all built-in combinators (such as `Diff.array(Diff.array())`) and user-defined `Diff.make` instances share one `DiffState` and `DiffConfig` natively through `Pure` composition without any internal context symbol. Once `state.remainingBudget < 0`, further comparisons SHALL abort and fall back immediately to `DiffResult.different(expected, actual)` or linear remove-then-add replacements rather than treating exhaustion as inequality.
7. WHEN `@fncts/base` is built, THEN `packages/base/src/control/Pure/core.ts`, `packages/base/src/data/Diff/DiffResult/*`, `env.ts`, `definition.ts`, `lcs.ts`, and `api.ts` SHALL have zero runtime dependencies on `Showable`, `Pure/api.ts`, `Pure/runtime.ts`, `Environment/api.ts`, collection/ADT modules, or external packages. Only `packages/base/src/data/Diff/run.ts` SHALL import `Environment` and `Pure/runtime.ts`, and only `packages/base/src/data/Diff/render.ts` (and the `@fncts/base/data/Diff` barrel) SHALL depend on `Showable`.

## R2. Bounded LCS algorithm, `Diff.unknown` structural dispatcher, and combinators

As a library consumer, I want built-in structural diffing for standard JavaScript and `fncts` types plus composable `Diff` combinators so that common data structures produce readable diffs with bounded compute time.

### Acceptance criteria

1. WHEN `diffSequence(expected, actual, equals, maxMatrixSize?)` runs as a `PDiffComputation<ReadonlyArray<DiffOp<A>>>`, THEN it SHALL first trim the shared prefix and shared suffix — explicitly charging 1 unit against `DiffState.remainingBudget` before EVERY prefix and suffix comparison `equals(...)` and stopping trimming immediately if the budget becomes exhausted (`remainingBudget < 0`) — to produce trimmed lengths `N'` and `M'`. It SHALL admit the DP matrix iff `N' * M' <= effectiveMaxMatrixSize` (default `config.maxLcsMatrix = 250_000`) AND the read-only check `remainingBudget >= N' * M'` succeeds (without reserving `N' * M'` upfront). It SHALL execute inner `equals` computations through `config.runStep` so `DiffState` updates are threaded accurately and fast, and SHALL guarantee a minimal keep/remove/add edit script only when the comparison completes without budget exhaustion.
2. IF trimmed lengths satisfy `N' * M' > effectiveMaxMatrixSize`, OR `remainingBudget < N' * M'`, OR the budget becomes exhausted at any point during prefix/suffix trimming or DP matrix construction, THEN `diffSequence` SHALL abort the DP matrix immediately (never treating exhaustion as `equals === false`), commit the updated `DiffState`, and emit all trimmed expected items as `Remove` followed by all trimmed actual items as `Add` while preserving only prefix/suffix items already confirmed equal before exhaustion as `Keep`.
3. WHEN `Diff.array(elementDiff?)` or `Diff.iterable(..., elementDiff?)` matches elements, THEN if `elementDiff` is supplied it SHALL match elements with `(a, b) => elementDiff.diff(a, b).map((r) => !hasChanges(r))` and pair adjacent `Remove`/`Add` elements with `elementDiff.diff(removed, added)`; if `elementDiff` is omitted it SHALL use `(a, b) => Object.is(a, b) ? succeedNow(true) : Diff.unknown.diff(a, b).map((r) => !hasChanges(r))` and pair adjacent `Remove`/`Add` elements with `Diff.unknown.diff(removed, added)`. It SHALL NOT use `Equatable.deepEquals` when an element `Diff` is supplied, and when `state.remainingBudget < 0` it SHALL abort matching and fall back to linear replacements.
4. WHEN `Diff.map(keyDiff?, valueDiff?)` diffs a JS `Map` (or `diffMapEntries` diffs keyed entries), THEN it SHALL retain original key values (`keyKind: "value"`) until rendering, match keys by `SameValueZero` (for JS `Map` without `keyDiff`) or `keyDiff.diff(ek, ak).map((r) => !hasChanges(r))` (when `keyDiff` is supplied), match each actual entry at most once in iteration order, compare matched values with `valueDiff.diff` or `Diff.unknown.diff`, and treat entry order as irrelevant so reordered equal maps produce `Identical`.
5. WHEN `Diff.unknown` (a `Diff<unknown>` instance) runs via `Diff.unknown.diff(expected, actual)` or `Diff.unknown.run(expected, actual, options?)`, THEN it SHALL dispatch only on standard JavaScript types and the `[Symbol.diff]` protocol in order: reference/primitive equality (`Object.is`), `isDiffable(expected)` via `getDiffableMethod`, multi-line strings, JS `Array`, JS `Map` (`keyKind: "value"`), JS `Set`, plain JS objects (`keyKind: "property"`), and fallback `DiffResult.Different(expected, actual)`. It SHALL NOT contain hardcoded checks or imports for `fncts` library types (`Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, `Either`).
6. WHEN core `fncts` data types (`Maybe`, `Either`, `Conc`, `List`, `Vector`, `HashMap`, `HashSet`) are diffed through `Diff.unknown`, THEN they SHALL dispatch through `[Symbol.diff](actual: unknown): DiffComputation` (`Diffable`) implemented directly in their own `definition.ts` modules. Those `definition.ts` files SHALL import helpers directly from the collection-independent leaf modules (`@fncts/base/control/Pure/core`, `@fncts/base/data/Diff/env`, `@fncts/base/data/Diff/DiffResult/constructors`, `@fncts/base/data/Diff/api`) and SHALL NOT import `@fncts/base/data/Diff` barrel, `@fncts/base/data/Diff/run`, `Pure/api.ts`, or `Pure/runtime.ts`. `HashMap[Symbol.diff]` SHALL pass `keyEquals: (ek, ak) => this.config.equals(ak)(ek)` with `keyKind: "value"` to `diffMapEntries`, and `HashSet[Symbol.diff]` SHALL pass `equals: (a, b) => this.config.equals(b)(a)` to `diffSetEntries` so diffs agree with each collection's configured `HashEq` membership equality.
7. WHEN `Diff.unknown` or any built-in combinator produces a `Sequence`, `Record`, `Set`, or `Lines` result where `!hasChanges(result)`, THEN it SHALL normalize that result to `DiffResult.identical(expected)`.
8. WHEN `packages/base/src/data/Diff/api.ts` is imported, THEN it SHALL export `Diff.make`, `Diff.unknown`, `Diff.struct`, `Diff.array`, `Diff.iterable`, `Diff.map`, `Diff.set`, `Diff.string`, `Diff.contramap`, `diffIterable`, `diffMapEntries`, and `diffSetEntries`.
9. WHEN `Diff.unknown` diffs two distinct values that contain circular references, THEN it SHALL handle cycles safely through `DiffState.stack` and `DiffConfig.maxDepth` without throwing a stack overflow error.
10. WHEN `Maybe` (`Just`/`Nothing`) or `Either` (`Left`/`Right`) implements `[Symbol.diff]`, THEN two `Just` values, two `Left` values, or two `Right` values SHALL recursively diff their inner payloads using `Diff.unknown.diff(...)`.
11. WHEN `Diff.unknown` compares plain objects with missing or extra keys, THEN it SHALL emit `Remove` for keys present only in `expected`, `Add` for keys present only in `actual`, `Keep` for matching keys, and `Change` for differing keys.

## R3. `ShowDoc` rendering of `DiffResult`

As a test author, I want `DiffResult` values rendered through `ShowDoc` and `ShowConfig` so that diff output obeys repository styling, color control, width, depth, and truncation configuration.

### Acceptance criteria

1. WHEN `render(options?)` (`@@ pipeable fncts.DiffResult render`) or `renderDiffResult(result, options?)` is called in `packages/base/src/data/Diff/render.ts`, THEN it SHALL return a `ShowComputation` producing a `ShowDoc` using `"success"` (green) for removed/expected items (`- `), `"error"` (red) for added/actual items (`+ `), and `"dim"` for context headers and collapse/truncation notices.
2. WHEN a diff contains runs of unchanged lines or entries longer than twice `contextLines` (default `3`), THEN `renderDiffResult` SHALL keep up to `contextLines` unchanged items before and after each change and replace the skipped middle run with a dim collapse line.
3. WHEN `renderDiffResult` expands a `Record`, `Sequence`, or `Set` container, THEN it SHALL enforce `config.depth` using `ShowComputation` state (`state.depth > config.depth` emits `[label ?? "Object" | "Array" | "Set"]` styled `"special"` and skips children, matching `formatBlock` semantics in `packages/base/src/data/Showable/formatter.ts`), increment `state.depth` while rendering children, and restore `prevDepth` afterward.
4. WHEN visible entries or lines of a `Sequence`, `Set`, `Record`, or `Lines` diff exceed `limit = Math.max(0, config.maxArrayLength)` after context collapsing, THEN `renderDiffResult` SHALL reserve slots for changed entries (`Remove`, `Add`, `Change`) first before filling any remaining slots with unchanged context entries (`Keep`, collapse notices), preferring context adjacent to selected changes, render the selected entries in original order, and append a `"dim"` trailer using singular/plural forms (`... 1 more item` / `... N more items`, `... 1 more entry` / `... N more entries`, or `... 1 more line` / `... N more lines`, never literal `item(s)`). With `limit === 0`, it SHALL emit zero entries plus the trailer.
5. WHEN `renderDiffResult` renders a `RecordDiffEntry` with `keyKind: "value"`, THEN it SHALL format `entry.key` through `formatValue` using the caller's `ShowConfig`.
6. WHEN `ShowConfig` sets `colors: false`, `depth`, `maxArrayLength`, or `maxStringLength`, THEN `renderDiffResult` SHALL propagate those settings into every container and nested formatted value and emit no ANSI escape codes when `colors: false`.
7. WHEN `render` / `renderDiffResult` renders a `DiffResult.Lines` node, THEN each line SHALL escape C0/C1 control characters (`[\x00-\x1f\x7f-\x9f]`) via `escapeFn` from `packages/base/src/data/Showable/util.ts` (so terminal control sequences such as `\u001b[2J` cannot clear or recolor output, even when `colors: false`). WHEN `escapeBackslashes !== false` (the default for raw string diffs), it SHALL also escape literal backslashes (`\` -> `\\`) so raw strings like `"x".repeat(81) + "\u001b"` and `"x".repeat(81) + "\\x1b"` remain visibly distinct; WHEN `escapeBackslashes === false` (used for already-formatted `Showable` fallback lines), it SHALL leave existing backslashes unescaped to avoid double-escaping. Each line SHALL be prefixed with `- `, `+ `, or `  ` and styled consistently with `"success"`, `"error"`, or unstyled text respectively.

## R4. Structural `AssertionMeta` and removal of hardcoded names in `TestRenderer`

As a library consumer, I want equality assertions and core combinators to expose structural metadata so that the test renderer never relies on library-specific assertion names or operator strings.

### Acceptance criteria

1. WHEN `packages/test/src/data/AssertionMeta.ts` is imported, THEN it SHALL export `AssertionMetaTag`, named interfaces (`EqualityMeta`, `NegationMeta`, `LabelMeta`, `CombinatorMeta`), `AssertionMeta` (`@@ type fncts.test.data.AssertionMeta`, `@@ companion fncts.test.data.AssertionMetaOps`), `AssertionMetaOps`, static constructors (`@@ static fncts.test.data.AssertionMetaOps equality`, `negation`, `label`, `combinator`), fluent guards (`@@ fluent fncts.test.data.AssertionMeta isEquality`, `isNegation`, `isLabel`, `isCombinator`), and `match` (`@@ pipeable fncts.test.data.AssertionMeta match`).
2. WHEN `AssertionIO` or `Assertion` is constructed, THEN it SHALL accept an optional `readonly meta?: AssertionMeta` field stored on the instance.
3. WHEN `Assertion.equality(name, expected, run, diff?)` is called, THEN it SHALL construct an `Assertion` with `AssertionMeta.Equality(expected, diff)` attached, so any custom assertion with an arbitrary name receives full equality diff rendering without registering a custom formatter.
4. WHEN `strictEqualTo`, `deepEqualTo`, and `equals` are called, THEN they SHALL be constructed with `Assertion.equality`, and `deepEqualTo` and `equals` SHALL accept an optional `diff?: Diff<A>` parameter.
5. WHEN `not`, `label`, `and`, and `or` are called on `Assertion` (and `label`, `and`, `or` on `AssertionIO`), THEN they SHALL attach `AssertionMeta.Negation`, `AssertionMeta.Label`, and `AssertionMeta.Combinator` respectively.
6. WHEN `packages/test/src/control/TestRenderer/formatters.ts` is inspected, THEN it SHALL contain no hardcoded `EQUALITY_ASSERTIONS` set, no hardcoded `BOOLEAN_COMBINATORS` set, no `r.name === "not"` check, and no `r.op === ":"` check; `equalityAssertionFormatter`, `labelAssertionFormatter`, `negationAssertionFormatter`, and `booleanCombinatorFormatter` SHALL dispatch on `AssertionMeta` (while preserving `Assertion.rec` chain unwrapping and effective negation tracking).
7. WHEN `AssertionValue.isSameAssertionAs` runs during `traverseResult` (`packages/test/src/data/AssertionValue/api.ts`), THEN it SHALL use exact assertion-instance identity (`self.assertion.value === that.assertion.value`) for traversal termination and deduplication, so identically rendered nested wrappers (such as three nested `Assertion.rec("same", ...)` wrappers around `Assertion.equality("same", 2, ...)`) never stop traversal prematurely or drop inner equality metadata.
8. WHEN an `Assertion` or `AssertionIO` is constructed without `meta`, THEN `TestRenderer` SHALL fall through cleanly to `recursiveAssertionFormatter` or `genericAssertionFormatter` and still render its `Render` tree.

## R5. Layered equality diff rendering in `TestRenderer`

As a test author, I want equality assertion failures to display unified diffs for structured and multi-line values, compact output for simple primitives, and a clear hint when unequal values serialize identically.

### Acceptance criteria

1. WHEN a positive equality assertion fails (`meta._tag === AssertionMetaTag.Equality` and `ctx.isNegated === false`) and `showDiff !== false`, THEN `packages/test/src/control/TestRenderer/diff.ts` SHALL resolve the diff in four layers:
   1. Explicit `meta.diff` attached to the assertion (if provided).
   2. `[Symbol.diff]` protocol on `meta.expected` (via `getDiffableMethod`, which handles custom `Diffable` types as well as `fncts` core types `Maybe`, `Either`, `Conc`, `List`, `Vector`, `HashMap`, and `HashSet`).
   3. Built-in JS structural diff via `Diff.unknown`.
   4. Line-based unified diff fallback over `Showable` formatted outputs (formatted with `compact: false`) when layers 1 through 3 return `DiffResult.Different(expected, actual)` and either formatted value spans multiple lines.
2. WHEN a negated equality assertion fails (`ctx.isNegated === true`), THEN the renderer SHALL output `Expected not:` and `Actual:` without computing or printing a diff.
3. WHEN a positive equality assertion fails and `showDiff === false`, THEN the renderer SHALL output `Expected:` and `Actual:` without computing or printing a diff.
4. WHEN a positive equality assertion fails and `isCompactPrimitive(expected) && isCompactPrimitive(actual)` (`null`, `undefined`, `number`, `boolean`, `bigint`, `symbol`, or a single-line `string` with `length <= 80`, `LONG_STRING_DIFF_THRESHOLD = 80`), THEN the renderer SHALL render compact `Expected:` and `Actual:` blocks instead of a unified diff header regardless of whether the diff result is `Different` or a changed structural result such as `Lines`.
5. WHEN a positive equality assertion fails on any other differing values — including structured values, single-line non-primitives such as `Date` or `RegExp`, multi-line values, and strings where either contains `\n` or has raw length greater than `LONG_STRING_DIFF_THRESHOLD` (`80`) — THEN the renderer SHALL output a unified header (`- Expected` styled `"success"`, `+ Actual` styled `"error"`) followed by indented diff lines with `- `, `+ `, and `  ` prefixes and unchanged runs collapsed outside `diffContextLines`. Differing strings (`typeof expected === "string" && typeof actual === "string" && expected !== actual`) SHALL be diffed from their raw text before `Showable` display limits (`maxStringLength`) are applied, so equal-length strings differing after character 100 render a real diff rather than an identical-serialization hint.
6. WHEN a positive equality assertion fails AND either `!rawResult.hasChanges` or `rawResult._tag === DiffResultTag.Different`, AND both `Showable` outputs serialize to the exact same string (with `colors: false`), THEN the renderer SHALL render `Expected:` and `Actual:` plus a `"dim"` hint: `"Both values display the same text. Review whether the assertion requires the same object or uses a custom equality rule (Eq)."`. Changed structural results (`Lines`, `Sequence`, `Record`, `Set` with `rawResult.hasChanges === true`) SHALL take precedence over equal truncated displays (for example, `[0, 1]` vs `[0, 2]` with `maxArrayLength: 1` MUST render its unified diff rather than the identical-display hint).
7. WHEN a positive equality assertion fails and `!hasChanges(rawResult)` (for example, a custom `Diff` returns `Identical` or an all-`Keep` `Record`) while the formatted `Showable` outputs visibly differ, THEN the renderer SHALL render `Expected:` and `Actual:` plus a `"dim"` note: `"The diff reported no differences, but the assertion failed."` (and SHALL NOT emit the identical-display hint).
8. WHEN equality assertions are nested inside `isJust`, `every`, `label`, or boolean combinators (`&&`, `||`), THEN the diff output SHALL indent cleanly inside the outer assertion chain.

## R6. Configuration propagation and non-Node runtime safety

As a test author, I want renderer configuration and non-Node environments to work consistently with equality diff rendering.

### Acceptance criteria

1. WHEN `TestRendererConfig` is defined in `packages/test/src/control/TestRenderer/ConsoleRenderer.ts`, THEN it SHALL include optional `readonly showDiff?: boolean` (default `true`) and `readonly diffContextLines?: number` (default `3`), and pass them to `createTestFormatters`.
2. WHEN `ConsoleRenderer.renderTestResult` runs with `colors`, `depth`, `maxArrayLength`, `maxStringLength`, `breakLength`, `showDiff`, or `diffContextLines`, THEN those options SHALL propagate into the rendered equality diff output.
3. WHEN `globalThis.process` is `undefined`, THEN `Diff`, `renderDiffResult`, and `ConsoleRenderer.renderTestResult` SHALL execute without throwing and emit no ANSI escape codes when color detection falls back to `false`.

## R7. Build, circular-dependency, and test verification

As a package maintainer, I want clean builds, zero circular dependencies, and passing test suites across `@fncts/base` and `@fncts/test`.

### Acceptance criteria

1. WHEN `pnpm build` runs across the workspace, THEN TypeScript compilation SHALL succeed with zero errors.
2. WHEN `pnpm --filter @fncts/base circular` and `pnpm --filter @fncts/test circular` run, AND when the compiler-generated ESM dependency graph is checked after `pnpm build`, THEN `dpdm` SHALL report zero circular dependencies (including ensuring `tsplus` rewrites do not route core `definition.ts` files through the `@fncts/base/data/Diff` barrel).
3. WHEN `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run && CI=1 pnpm --filter @fncts/test test run` runs, THEN all unit tests in both packages SHALL pass.
