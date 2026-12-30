# Design: Equality diff rendering and assertion metadata

Status: Draft. Ready for review.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).

## Overview

This design adds data-driven equality diff rendering to `@fncts/test` and removes all hardcoded assertion names and combinator operators from `TestRenderer`. It introduces a zero-dependency `Diff<A>` typeclass, `Diffable` (`Symbol.diff`) protocol, `DiffResult` algebraic data type, bounded LCS/Myers diff helper, structural `Diff.unknown` dispatcher, combinators, and `ShowDoc` diff renderer in `@fncts/base`. In `@fncts/test`, an `AssertionMeta` tagged union on `AssertionIO` and `Assertion` carries semantic metadata for equality assertions, negation, labels, and boolean combinators so `TestRenderer` dispatches structurally rather than matching string names or operator tokens.

## Architecture

```
Assertion.equality(name, expected, run, diff?) / strictEqualTo / deepEqualTo / equals
Assertion.not / label / and / or   (and AssertionIO.label / and / or)
  │   attaches AssertionMeta = Equality | Negation | Label | Combinator
  ▼
AssertionIO / Assertion (packages/test/src/control/)
  │   meta?: AssertionMeta (pure data from packages/test/src/data/AssertionMeta.ts)
  ▼
ConsoleRenderer.renderTestResult(result, config?)
  │   TestRendererConfig adds showDiff?: boolean, diffContextLines?: number
  ▼
createTestFormatters(snippets?, diffOptions?) (packages/test/src/control/TestRenderer/formatters.ts)
  │   dispatches strictly on AssertionMeta (no name/operator string sets):
  │     1. Custom user formatters (highest precedence)
  │     2. equalityAssertionFormatter  -> meta._tag === Equality
  │     3. labelAssertionFormatter     -> meta._tag === Label
  │     4. negationAssertionFormatter  -> meta._tag === Negation
  │     5. booleanCombinatorFormatter  -> meta._tag === Combinator
  │     6. recursiveAssertionFormatter -> Assertion.rec chain
  │     7. genericAssertionFormatter   -> fallback (<actual> did not satisfy <render>)
  ▼
formatEqualityDiff(expected, actual, ctx, options) (packages/test/src/control/TestRenderer/diff.ts)
  ├─► if ctx.isNegated              -> Expected not: / Actual: (no diff)
  ├─► if options.showDiff === false -> Expected: / Actual: (no diff)
  ├─► Layered diff resolution:
  │     1. meta.diff (explicit Diff<A> on assertion)
  │     2. getDiffableMethod(expected) ([Symbol.diff] — custom & fncts core types)
  │     3. Diff.unknown (standard JS structural rules only)
  │     4. Showable line-diff fallback (compact: false) when layer 1-3 returns Different
  │        and either formatted value spans multiple lines
  ├─► Format expected and actual (colors: false) to detect identical serialization
  ├─► if formattedExpected === formattedActual
  │     -> Expected: / Actual: + dim hint ("Both values display the same text. ...")
  ├─► if !hasChanges(rawResult) (and formatted strings differ)
  │     -> Expected: / Actual: + dim note ("The diff reported no differences, but the assertion failed.")
  ├─► if both values are single-line primitives (strings with length <= 80)
  │     -> Expected: / Actual: (compact)
  └─► else (structured, multi-line, or string with length > 80)
        -> - Expected (success) / + Actual (error) header
           + indented renderDiffResult(result, { contextLines })
  ▼
ShowDoc.render(showConfig) (single pass with ANSI width handling and ShowConfig propagation)
```

## Key Decisions

### Decision 1: Place `Diff`, `Diffable`, and `DiffResult` in `@fncts/base` vs `@fncts/test`

**Context:** Both equality diff rendering and future non-test utilities need structured diffs over core `fncts` types (`Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, `Either`).

**Options Considered:**
1. Place `Diff`, `Diffable`, and `DiffResult` in `packages/base/src/data/Diff/` alongside `Eq`, `Equatable`, and `Showable`. Pros: core data structures can implement `[Symbol.diff]` directly; any package can reuse `Diff` outside tests; matches repository conventions. Cons: adds a new module in `@fncts/base` and requires care to avoid circular imports during `dpdm` checks.
2. Keep `Diff` and `DiffResult` inside `packages/test`. Pros: leaves `@fncts/base` untouched. Cons: prevents core data structures from implementing `Symbol.diff` natively and limits reuse outside tests.

**Decision:** Option 1 (`@fncts/base`).

**Rationale:** Placing `Diff` alongside `Eq`, `Equatable`, and `Showable` gives `@fncts/base` a single home for value-inspection protocols and lets any package implement or consume `Diff`.

### Decision 2: Layered diff dispatch with `Showable` line-diff fallback and protocol-based `fncts` types

**Context:** Equality failures involve arbitrary combinations of custom domain types, standard JS types, `fncts` collections/ADTs, and custom `Showable` types. `Diff.unknown` should not hardcode knowledge of `fncts` library types.

**Options Considered:**
1. Layered dispatch: explicit `Diff<A>` -> `[Symbol.diff]` (implemented directly by `fncts` core types and custom types) -> standard JS structural `Diff.unknown` -> line-based unified diff on `Showable` output. Pros: zero external runtime dependencies, zero imports from `fncts` collections/ADTs inside `packages/base/src/data/Diff/`, mirrors `Equatable`/`Hashable`/`Showable`, and guarantees zero circular dependencies under `dpdm`. Cons: requires small `[Symbol.diff]` methods on core `fncts` `definition.ts` files.
2. Hardcode `fncts` type checks (`Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, `Either`) inside `Diff.unknown`. Pros: centralizes logic in one file. Cons: couples `Diff` to library internals and invites circular dependencies.
3. Add a third-party runtime dependency (such as `diff` or `jest-diff`). Pros: battle-tested diff library. Cons: adds a runtime dependency to `@fncts/test` and loses native `DiffResult` / `ShowDoc` integration.

**Decision:** Option 1 (layered dispatch with `[Symbol.diff]` on `fncts` core types).

**Rationale:** Keeping `Diff.unknown` limited to standard JS types plus `[Symbol.diff]` matches how `Equatable`, `Hashable`, and `Showable` work in `@fncts/base`, eliminates circular import risk, and lets any type opt into structured diffing cleanly.

### Decision 3: Unified diff for structured/multi-line values and compact `Expected:` / `Actual:` for simple primitives

**Context:** Equality failures range from `1` vs `2` to large nested objects, multi-line strings, and negated equality assertions (`not(deepEqualTo(x))`).

**Options Considered:**
1. Unified `- Expected` / `+ Actual` diff for structured values, multi-line values, and differing long/multi-line strings; compact `Expected:` / `Actual:` for short single-line primitives and `Expected not:` / `Actual:` for negated equality. Pros: concise for scalars, readable for complex structures, preserves negated-assertion output and existing scalar tests. Cons: requires a clear rule for choosing compact vs unified output.
2. Always render unified diff for every positive equality failure. Pros: one format. Cons: noisier for simple `1` vs `2` assertions and breaks scalar test expectations.
3. Keep `Expected:` / `Actual:` and append a separate `Diff:` block. Pros: shows full values alongside diff. Cons: duplicates output and makes large failures verbose.

**Decision:** Option 1.

**Rationale:** Matches developer expectations across test frameworks while keeping scalar and negated assertions concise.

### Decision 4: Structural `AssertionMeta` for both equality assertions and core combinators

**Context:** `TestRenderer/formatters.ts` currently hardcodes `EQUALITY_ASSERTIONS` (`deepEqualTo`, `strictEqualTo`, `equals`), `BOOLEAN_COMBINATORS` (`&&`, `||`), `r.name === "not"`, and `r.op === ":"`.

**Options Considered:**
1. Add an `AssertionMeta` tagged union (`Equality`, `Negation`, `Label`, `Combinator`) on `AssertionIO` and `Assertion` so equality assertions and core combinators both dispatch structurally without name or operator checks. Pros: completely decouples `TestRenderer` from library-specific assertion names and operators; zero circular deps because `AssertionMeta` lives in `packages/test/src/data/`; custom assertions created with `Assertion.equality` work out of the box. Cons: touches `AssertionIO` and `Assertion` constructors and combinators.
2. Replace only `EQUALITY_ASSERTIONS` and leave `not`, `:`, `&&`, `||` checks in `formatters.ts`. Pros: smaller diff. Cons: leaves hardcoded library names and operator tokens in the renderer.

**Decision:** Option 1.

**Rationale:** Replacing all four checks with a single small tagged union eliminates name/operator coupling cleanly across the renderer.

### Decision 5: Model `Diffable` and `Diff` as `Pure` computations (mirroring `Showable`)

**Context:** An imperative `DiffContext` + `diffWithContextSymbol` design duplicates state-threading machinery that `@fncts/base` already models cleanly with `Pure` in `Showable`.

**Options Considered:**
1. Model `DiffComputation = Pure<never, DiffState, DiffState, DiffConfig, never, DiffResult>` using `Environment<DiffConfig>` and immutable `DiffState`. Extract core `Pure` constructors/combinators into `Pure/core.ts`, read `DiffConfigTag` from `Environment<DiffConfig>` without importing `Environment/api.ts`, and inject `runStep` via `DiffConfig` from `Diff/run.ts` so `Conc`/`Either`/`Maybe`/`HashMap` keep `[Symbol.diff]` directly with zero circular dependencies. Make `Diff.unknown` a `Diff<unknown>` instance executed via fluent `.run(expected, actual, options?)`. Pros: eliminates `DiffContext`, `diffWithContextSymbol`, `ContextAwareDiff`, `runDiffWithContext`, and `DiffBudget`; mirrors `Showable`; every built-in and user-defined `Diff<A>` shares one budget and cycle stack natively. Cons: adds `Pure/core.ts`, `Diff/env.ts`, and `Diff/run.ts`.
2. Keep mutable `DiffContext` and `diffWithContextSymbol`. Pros: no changes to `control/Pure`. Cons: duplicates `Pure` state threading and requires an internal symbol for combinator composition.

**Decision:** Option 1 (`Pure`-based `DiffComputation` with `Environment<DiffConfig>`).

**Rationale:** Aligns `Diffable`/`Diff` with `Showable`, removes all manual context-propagation symbols, and keeps `[Symbol.diff]` on all seven core `fncts` types without circular imports.

## Components and Interfaces

### 0. `packages/base/src/control/Pure/core.ts` (new leaf module)

Extracts the collection-independent `Pure` constructors and state/environment primitives (`succeedNow`, `succeed`, `defer`, `flatMap`, `map`, `zipLeft`, `zipRight`, `cross`, `crossWith`, `get`, `gets`, `getsPure`, `modify`, `put`, `update`, `unit`, `environment`, `environmentWith`, `environmentWithPure`, `provideEnvironment`) out of `packages/base/src/control/Pure/api.ts`. This module imports only `Pure/definition.ts` and `data/function.ts` (zero imports of `Conc`, `Either`, `Maybe`, `HashMap`, `Environment`, `Cause`, or `Exit`). `packages/base/src/control/Pure.ts` re-exports `./Pure/core.js`, so all existing `Pure` APIs and `tsplus` extensions remain source-compatible.

### 1. `packages/base/src/data/Diff/DiffResult/` (new, matching `ShowDoc` layout)

Zero-dependency algebraic data type for structured diffs, split into definition, constructors, api, and barrel modules matching `packages/base/src/data/Showable/ShowDoc/`:

- `packages/base/src/data/Diff/DiffResult/definition.ts`:
  - `DiffResultTag`, named variant interfaces, `DiffResult` union (`@@ type fncts.DiffResult`, `@@ companion fncts.DiffResultOps`), `DiffResultOps` companion interface/const, and fluent guards (`@@ fluent fncts.DiffResult isIdentical`, `isDifferent`, `isLines`, `isSequence`, `isRecord`, `isSet`).
- `packages/base/src/data/Diff/DiffResult/constructors.ts`:
  - Static constructors annotated `@@ static fncts.DiffResultOps` (`identical`, `different`, `lines`, `sequence`, `record`, `set`).
- `packages/base/src/data/Diff/DiffResult/api.ts`:
  - `hasChanges` annotated `@@ getter fncts.DiffResult hasChanges` (callable as `result.hasChanges` or imported directly as `hasChanges(result)`).
  - `match` annotated `@@ pipeable fncts.DiffResult match` (exhaustive tag match, mirroring `ShowDoc.match`).
- `packages/base/src/data/Diff/DiffResult.ts`: barrel with `codegen:start` comment.

All `DiffResult` modules have zero dependencies on `Showable`, `Pure`, or collection/ADT modules.

```ts
// packages/base/src/data/Diff/DiffResult/definition.ts
export const enum DiffResultTag {
  Identical = "Identical",
  Different = "Different",
  Lines = "Lines",
  Sequence = "Sequence",
  Record = "Record",
  Set = "Set",
}

export interface KeepLine {
  readonly _tag: "Keep";
  readonly line: string;
}

export interface RemoveLine {
  readonly _tag: "Remove";
  readonly line: string;
}

export interface AddLine {
  readonly _tag: "Add";
  readonly line: string;
}

export type LineDiffOp = KeepLine | RemoveLine | AddLine;

export interface KeepValue {
  readonly _tag: "Keep";
  readonly value: unknown;
}

export interface RemoveValue {
  readonly _tag: "Remove";
  readonly value: unknown;
}

export interface AddValue {
  readonly _tag: "Add";
  readonly value: unknown;
}

export interface ChangeDiff {
  readonly _tag: "Change";
  readonly diff: DiffResult;
}

export type SetDiffOp = KeepValue | RemoveValue | AddValue;

export type SequenceDiffOp = KeepValue | RemoveValue | AddValue | ChangeDiff;

export type RecordDiffOp = SequenceDiffOp;

export type RecordKeyKind = "property" | "value";

export interface RecordDiffEntry {
  readonly key: unknown;
  readonly keyKind?: RecordKeyKind;
  readonly op: RecordDiffOp;
}

export interface IdenticalDiff {
  readonly _tag: DiffResultTag.Identical;
  readonly value: unknown;
}

export interface DifferentDiff {
  readonly _tag: DiffResultTag.Different;
  readonly expected: unknown;
  readonly actual: unknown;
}

export interface LinesDiff {
  readonly _tag: DiffResultTag.Lines;
  readonly ops: ReadonlyArray<LineDiffOp>;
  readonly escapeBackslashes?: boolean;
}

export interface SequenceDiff {
  readonly _tag: DiffResultTag.Sequence;
  readonly label: string | undefined;
  readonly open: string;
  readonly close: string;
  readonly ops: ReadonlyArray<SequenceDiffOp>;
}

export interface RecordDiff {
  readonly _tag: DiffResultTag.Record;
  readonly label: string | undefined;
  readonly open: string;
  readonly close: string;
  readonly entries: ReadonlyArray<RecordDiffEntry>;
}

export interface SetDiff {
  readonly _tag: DiffResultTag.Set;
  readonly label: string | undefined;
  readonly open: string;
  readonly close: string;
  readonly ops: ReadonlyArray<SetDiffOp>;
}

/**
 * @@ type fncts.DiffResult
 * @@ companion fncts.DiffResultOps
 */
export type DiffResult = IdenticalDiff | DifferentDiff | LinesDiff | SequenceDiff | RecordDiff | SetDiff;

/**
 * @@ type fncts.DiffResultOps
 */
export interface DiffResultOps {}

export const DiffResult: DiffResultOps = {};

/**
 * @@ fluent fncts.DiffResult isIdentical
 */
export function isIdentical(self: DiffResult): self is IdenticalDiff;
// ... isDifferent, isLines, isSequence, isRecord, isSet with @@ fluent fncts.DiffResult
```

Canonical change predicate and exhaustive matcher in `packages/base/src/data/Diff/DiffResult/api.ts`:

```ts
/**
 * @@ getter fncts.DiffResult hasChanges
 */
export function hasChanges(self: DiffResult): boolean {
  switch (self._tag) {
    case DiffResultTag.Identical:
      return false;
    case DiffResultTag.Different:
      return true;
    case DiffResultTag.Lines:
      return self.ops.some((op) => op._tag !== "Keep");
    case DiffResultTag.Sequence:
      return self.ops.some(
        (op) => op._tag === "Remove" || op._tag === "Add" || (op._tag === "Change" && hasChanges(op.diff)),
      );
    case DiffResultTag.Record:
      return self.entries.some(
        (entry) =>
          entry.op._tag === "Remove" ||
          entry.op._tag === "Add" ||
          (entry.op._tag === "Change" && hasChanges(entry.op.diff)),
      );
    case DiffResultTag.Set:
      return self.ops.some((op) => op._tag !== "Keep");
  }
}

/**
 * @@ pipeable fncts.DiffResult match
 */
export function match<A, B, C, D, E, F>(cases: {
  Identical: (diff: IdenticalDiff) => A;
  Different: (diff: DifferentDiff) => B;
  Lines: (diff: LinesDiff) => C;
  Sequence: (diff: SequenceDiff) => D;
  Record: (diff: RecordDiff) => E;
  Set: (diff: SetDiff) => F;
}): (self: DiffResult) => A | B | C | D | E | F;
```

`hasChanges` (`self.hasChanges`) is the single definition of "no changes" shared by `Diff/api.ts` and `TestRenderer/diff.ts`.

### 2. `packages/base/src/data/Diff/env.ts` (new) and `packages/base/src/data/Diff/definition.ts` (updated)

`packages/base/src/data/Diff/env.ts` defines the `Pure` environment and state model (mirroring `packages/base/src/data/Showable/env.ts`):

```ts
import type { Environment } from "@fncts/base/data/Environment/definition";
import type { DiffResult } from "./DiffResult/definition.js";

import { environmentWith, environmentWithPure, gets, getsPure, modify } from "@fncts/base/control/Pure/core";
import { Tag } from "@fncts/base/data/Tag/definition";

export const DEFAULT_MAX_DIFF_BUDGET = 250_000;
export const DEFAULT_MAX_DIFF_DEPTH  = 100;
export const DEFAULT_MAX_LCS_MATRIX  = 250_000;

export interface DiffOptions {
  readonly maxBudget: number;
  readonly maxDepth: number;
  readonly maxLcsMatrix: number;
}

export interface DiffConfig extends DiffOptions {
  readonly runStep: <A>(computation: PDiffComputation<A>, state: DiffState) => readonly [DiffState, A];
}

export const DiffConfigTag: Tag<DiffConfig> = new Tag<DiffConfig>("fncts.Diff.DiffConfig");

export type DiffStackEntry = readonly [expected: unknown, actual: unknown, comparator: object];

export interface DiffState {
  readonly remainingBudget: number;
  readonly stack: ReadonlyArray<DiffStackEntry>;
}

export type PDiffComputation<A> = Pure<never, DiffState, DiffState, DiffConfig, never, A>;
export type DiffComputation = PDiffComputation<DiffResult>;

export function initialDiffState(config: DiffConfig): DiffState {
  return { remainingBudget: config.maxBudget, stack: [] };
}

// Reads DiffConfigTag from env.map via Symbol.iterator matching
// `curTag === DiffConfigTag || curTag.id === DiffConfigTag.id`, throwing
// `new Error("DiffConfig not found in Environment")` if absent. Keeps env.ts
// free of runtime imports of Environment/api.ts, HashMap, or Maybe.
export function readDiffConfig(env: Environment<DiffConfig>): DiffConfig;

export const getConfig: PDiffComputation<DiffConfig>;
export function withConfig<A>(f: (config: DiffConfig) => PDiffComputation<A>): PDiffComputation<A>;
export const getState: PDiffComputation<DiffState>;
export function consumeBudget(cost?: number): PDiffComputation<boolean>;
export const remainingBudget: PDiffComputation<number>;
export const isBudgetExhausted: PDiffComputation<boolean>;
```

`packages/base/src/data/Diff/definition.ts` defines the `Pure`-based typeclass and symbol protocol with no `DiffContext` or `diffWithContextSymbol`:

```ts
import type { DiffComputation } from "./env.js";

export const diffSymbol: unique symbol = Symbol.for("fncts.Diffable");

/**
 * @@ static fncts.builtin.SymbolOps diff
 */
export const _diff: typeof diffSymbol = diffSymbol;

/**
 * @@ type fncts.Diffable
 * @@ companion fncts.DiffableOps
 */
export interface Diffable {
  [diffSymbol](actual: unknown): DiffComputation;
}

/**
 * @@ type fncts.DiffableOps
 */
export interface DiffableOps {}

export const Diffable: DiffableOps = {};

/**
 * @@ type fncts.Diff
 * @@ companion fncts.DiffOps
 */
export interface Diff<A> {
  readonly diff: (expected: A, actual: A) => DiffComputation;
}

/**
 * @@ type fncts.DiffOps
 */
export interface DiffOps {}

export const Diff: DiffOps = {};

/**
 * @@ static fncts.DiffOps __call
 */
export function makeDiff<A>(D: Diff<A>): Diff<A> {
  return D;
}

export function getDiffableMethod(value: object): ((actual: unknown) => DiffComputation) | undefined;

/**
 * @@ static fncts.DiffableOps isDiffable
 */
export function isDiffable(value: unknown): value is Diffable;
```

`getDiffableMethod` walks the prototype chain with `Object.getOwnPropertyDescriptor` and returns the method only when `typeof descriptor.value === "function"`, never invoking getters.

### 3. `packages/base/src/data/Diff/lcs.ts` (updated)

Zero-dependency bounded sequence diff helper returning a `PDiffComputation`:

```ts
export interface KeepOp<A> {
  readonly _tag: "Keep";
  readonly value: A;
}

export interface RemoveOp<A> {
  readonly _tag: "Remove";
  readonly value: A;
}

export interface AddOp<A> {
  readonly _tag: "Add";
  readonly value: A;
}

export type DiffOp<A> = KeepOp<A> | RemoveOp<A> | AddOp<A>;

export function diffSequence<A>(
  expected: ReadonlyArray<A>,
  actual: ReadonlyArray<A>,
  equals: (a: A, b: A) => PDiffComputation<boolean>,
  maxMatrixSize?: number,
): PDiffComputation<ReadonlyArray<DiffOp<A>>>;
```

Algorithm and budget contract:
1. Read `config` via `withConfig` and `state` via `getsPure`. Inside the tight prefix/suffix/DP loops, step inner `equals(x, y)` computations via `config.runStep(equals(x, y), state)` so `DiffState` updates are threaded immutably without importing `Pure/runtime.ts`.
2. Trim the shared prefix and suffix. Before EVERY prefix comparison and EVERY suffix comparison, charge 1 unit against `state.remainingBudget`. If `state.remainingBudget < 0` before or after `equals(...)`, stop trimming immediately and emit all remaining untrimmed items as `Remove` then `Add` (preserving only prefix/suffix items already confirmed equal before exhaustion as `Keep`).
3. Check DP matrix admission using `N' * M' <= (maxMatrixSize ?? config.maxLcsMatrix)` AND the **read-only** check `state.remainingBudget >= N' * M'`. Do NOT subtract `N' * M'` upfront, so recursive comparisons inside the matrix keep access to the remaining budget.
4. While filling the DP table, charge 1 unit against `state.remainingBudget` per cell before invoking `config.runStep(equals(a, b), state)`.
5. **Mid-matrix abort:** if `state.remainingBudget < 0` at any point during DP construction, **immediately abort the DP matrix** (never treat exhaustion as `equals === false`), commit the updated `state` with `put(state)`, and emit all trimmed expected items as `Remove` followed by all trimmed actual items as `Add` (keeping already-confirmed prefix/suffix items as `Keep`).
6. `diffSequence` guarantees a minimal edit script ONLY when `N' * M' <= effectiveMaxMatrixSize` AND the comparison completes without budget exhaustion.

### 4. `packages/base/src/data/Diff/api.ts` (updated) and `packages/base/src/data/Diff/run.ts` (new)

`packages/base/src/data/Diff/api.ts` constructs `Diff` instances (with `@@ static fncts.DiffOps` for constructors and `@@ pipeable fncts.Diff contramap`, matching `Eq`), exports reusable `Pure`-returning helpers for `Diffable` implementations, and implements the standard-JS + `[Symbol.diff]` dispatcher using `Pure/core.ts` only (zero imports from `Pure/runtime.ts`, `Environment`, `Showable`, or any `fncts` collection/ADT):

- `@@ static fncts.DiffOps make`: `make<A>(diff: (expected: A, actual: A) => DiffComputation): Diff<A>`
- `@@ static fncts.DiffOps unknown`: `unknown: Diff<unknown>` (a `Diff<unknown>` instance; call `Diff.unknown.diff(a, b)` inside `Pure` or `Diff.unknown.run(a, b, options?)` at the boundary)
- `@@ static fncts.DiffOps string`: `string: Diff<string>` (line-based diff via `diffSequence` when either string contains `\n` or differs meaningfully; `Identical` or `Different` otherwise)
- `@@ static fncts.DiffOps array`: `array<A>(elementDiff?: Diff<A>): Diff<ReadonlyArray<A>>`
- `@@ static fncts.DiffOps iterable`: `iterable<A>(label: string | undefined, open: string, close: string, elementDiff?: Diff<A>): Diff<Iterable<A>>`
- `@@ static fncts.DiffOps struct`: `struct<A extends Record<string, any>>(fields: { readonly [K in keyof A]: Diff<A[K]> }, label?: string): Diff<A>`
- `@@ static fncts.DiffOps map`: `map<K, V>(keyDiff?: Diff<K>, valueDiff?: Diff<V>): Diff<Map<K, V>>`
- `@@ static fncts.DiffOps set`: `set<A>(equals?: (a: A, b: A) => boolean): Diff<Set<A>>`
- `@@ pipeable fncts.Diff contramap`: `contramap<A, B>(f: (b: B) => A): (self: Diff<A>) => Diff<B>`
- `diffIterable<A>(expected: Iterable<A>, actual: Iterable<A>, options?: { readonly label?: string; readonly open?: string; readonly close?: string; readonly elementDiff?: Diff<A> }): DiffComputation`
- `diffMapEntries<K, V>(expected: Iterable<readonly [K, V]>, actual: Iterable<readonly [K, V]>, options?: { readonly label?: string; readonly open?: string; readonly close?: string; readonly keyKind?: "property" | "value"; readonly keyEquals?: (expectedKey: K, actualKey: K) => boolean; readonly keyDiff?: Diff<K>; readonly valueDiff?: Diff<V> }): DiffComputation`
- `diffSetEntries<A>(expected: Iterable<A>, actual: Iterable<A>, options?: { readonly label?: string; readonly open?: string; readonly close?: string; readonly equals?: (a: A, b: A) => boolean }): DiffComputation`

A shared `withGuard(expected, actual, comparator, body)` helper in `Diff/api.ts` enforces `DiffConfig.maxDepth`, charges 1 budget unit, checks `DiffState.stack` for active `[expected, actual, comparator]` cycles, pushes the stack entry immutably, runs `body`, normalizes via `hasChanges`, and restores `stack` (mirroring `formatValue` / `formatBlock` in `packages/base/src/data/Showable/formatter.ts`). `Diff.make` wraps its callback in `withGuard` so user-defined diffs automatically obey `maxBudget`, `maxDepth`, and cycle detection. In addition, child `diff.diff(a, b)` calls inside `Diff/api.ts` (`diffIterable`, `diffMapEntries`, `compareProperties`, `contramap`) go through a small `runChild(child, a, b)` helper that returns `succeedNow(different(a, b))` immediately if `state.remainingBudget < 0`, so even raw `Diff({ diff })` instances never keep executing after budget exhaustion. Because every combinator and `Diff.make` returns `DiffComputation`, explicit compositions such as `Diff.array(Diff.array())` and custom `[Symbol.diff]` methods share one `DiffState` and `DiffConfig` automatically without any internal context symbol.

`packages/base/src/data/Diff/run.ts` is the execution boundary (mirroring `packages/base/src/data/Showable/show.ts`) and is NEVER imported by core data structure `definition.ts` files:

```ts
export function resolveDiffConfig(options?: Partial<DiffOptions>): DiffConfig;

/**
 * @@ fluent fncts.Diff run
 */
export function run<A>(
  self: Diff<A>,
  expected: A,
  actual: A,
  options?: Partial<DiffOptions>,
): DiffResult;

export function runDiffComputation(
  computation: DiffComputation,
  options?: Partial<DiffOptions>,
): DiffResult;
```

`run` MUST be `@@ fluent fncts.Diff run` (not `@@ pipeable`) so `self: Diff<A>` fixes `A` before checking `expected` and `actual`, allowing heterogeneous calls such as `Diff.unknown.run(Just(1), Nothing())` while still rejecting mismatched types on typed diffs such as `Diff.string.run("a", 1)`.

`resolveDiffConfig` builds `env = Environment.empty.add(config, DiffConfigTag)` and populates `config.runStep`:
- Fast path: if `(comp as Primitive)._tag === PureTag.SucceedNow`, return `[state, (comp as SucceedNow).i0]` directly without entering `unsafeRun` (avoiding per-cell stack/Exit allocations on 250,000-cell primitive/string DP matrices).
- Otherwise: return `comp.provideEnvironment(env).unsafeRun(state)`.

When a pair is already active on `DiffState.stack`, `withGuard` returns `DiffResult.identical(expected)` to avoid infinite recursion. Any composed `Sequence`, `Record`, `Set`, or `Lines` result where `!hasChanges(result)` is normalized to `DiffResult.identical(expected)`. For standard JavaScript types and `[Symbol.diff]`, `Diff.unknown` inspects `expected` and `actual` in order:

1. `Object.is(expected, actual)` -> `Identical(expected)`.
2. `getDiffableMethod(expected)` when `expected` is an object -> delegates to `method.call(expected, actual)`.
3. Multi-line strings -> `DiffResult.Lines`.
4. JS `Array` -> `DiffResult.Sequence(undefined, "[", "]", ops)`.
5. JS `Map` -> `DiffResult.Record(undefined, "Map {", "}", entries)` with `keyKind: "value"`, keeping original key values until rendering.
6. JS `Set` -> `DiffResult.Set(undefined, "Set {", "}", ops)`.
7. Plain JS objects (same prototype or both plain objects) -> `DiffResult.Record(undefined, "{", "}", entries)` with `keyKind: "property"`.
8. Fallback -> `DiffResult.Different(expected, actual)`.

`Diff.unknown` MUST NOT import or special-case `Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, or `Either`.

**Sequence matching contract (`Diff.array`, `Diff.iterable`, `diffIterable`, and `Diff.unknown` on `Array`):**
- When an explicit `elementDiff` is supplied to `Diff.array(elementDiff)` or `Diff.iterable(..., elementDiff)`, element matching in `diffSequence` MUST use `(a, b) => elementDiff.diff(a, b).map((r) => !hasChanges(r))` (never `Equatable.deepEquals`), and adjacent `Remove`/`Add` pairs MUST be combined into `Change(nested)` via `elementDiff.diff(removed, added)` (emitting `Keep` instead if `!hasChanges(nested)`).
- When `elementDiff` is omitted (and inside `Diff.unknown`), element matching uses `(a, b) => Object.is(a, b) ? succeedNow(true) : Diff.unknown.diff(a, b).map((r) => !hasChanges(r))`, and adjacent `Remove`/`Add` pairs are combined with `Diff.unknown.diff(removed, added)` (emitting `Keep` if `!hasChanges(nested)`).
- If `state.remainingBudget < 0` during `diffSequence` or `Remove`/`Add` pairing, abort immediately and return `sequence(label, open, close, edits)` directly (preserving already-confirmed `Keep` items and linear `Remove`/`Add` edits without re-running `diffSequence`).

**Map matching contract (`Diff.map`, `diffMapEntries`, and `Diff.unknown` on JS `Map`):**
- Entries keep their original key values (`key: unknown`, `keyKind: "value"`). Keys are never converted to strings during matching; `renderDiffResult` formats them via `formatValue(entry.key)` using the caller's `ShowConfig`.
- Default matching (no `keyDiff`): JS `Map` matches keys with `SameValueZero` (matching `Map.prototype.get`, so distinct object keys never collide even when they serialize identically). Callers such as `HashMap[Symbol.diff]` supply `keyEquals` to `diffMapEntries` to match with the collection's own key equality.
- Custom `keyDiff`: two keys `ek` and `ak` match iff `keyDiff.diff(ek, ak)` produces `!hasChanges(result)`. Matching runs in iteration order and records matched actual entry indices so each actual entry is matched at most once.
- For each matched pair, compare values with `valueDiff.diff` or `Diff.unknown.diff`: emit `Keep` if `!hasChanges(nested)`, else `Change(nested)`. Unmatched expected entries emit `Remove`; unmatched actual entries emit `Add`. Matching is key-based rather than positional, so reordered maps with equal entries normalize to `Identical`.

### 4.1 `[Symbol.diff]` (`Diffable`) implementations on core `fncts` types

Each core `fncts` data type implements `[Symbol.diff](actual: unknown): DiffComputation` directly in its own `definition.ts` file (mirroring `[Symbol.equals]` and `[Symbol.hash]`). To avoid circular dependencies through `Pure/api.ts`, `Pure/runtime.ts`, `Environment`, or `Diff/render.ts`, these `definition.ts` files MUST import directly from the collection-independent leaf modules (`@fncts/base/control/Pure/core`, `@fncts/base/data/Diff/env`, `@fncts/base/data/Diff/DiffResult/constructors`, `@fncts/base/data/Diff/api`) and MUST NOT import `@fncts/base/data/Diff` barrel or `@fncts/base/data/Diff/run` (and MUST import `succeedNow` / `map` directly from `Pure/core` rather than relying on `Pure.*` companion auto-imports from `Pure/api`):

1. `packages/base/src/data/Maybe/definition.ts`: `Just` and `Nothing` (`Nothing` vs `Nothing` -> `succeedNow(identical(this))`; `Just` vs `Just` -> `Diff.unknown.diff(this.value, actual.value)` mapped into a labeled `"Just"` sequence; mismatched tags -> `succeedNow(different(this, actual))`).
2. `packages/base/src/data/Either/definition.ts`: `Left` and `Right` (`Left` vs `Left` -> `Diff.unknown.diff(this.left, actual.left)`; `Right` vs `Right` -> `Diff.unknown.diff(this.right, actual.right)`; mismatched tags -> `succeedNow(different(this, actual))`).
3. `packages/base/src/collection/immutable/Conc/definition.ts`: `Conc` (reuses `diffIterable` from `@fncts/base/data/Diff/api` with `label: "Conc"`, `open: "["`, `close: "]"`).
4. `packages/base/src/collection/immutable/List/definition.ts`: `Cons` and `Nil` (reuses `diffIterable` from `@fncts/base/data/Diff/api` with `label: "List"`, `open: "["`, `close: "]"`).
5. `packages/base/src/collection/immutable/Vector/definition.ts`: `Vector` (reuses `diffIterable` from `@fncts/base/data/Diff/api` with `label: "Vector"`, `open: "["`, `close: "]"`).
6. `packages/base/src/collection/immutable/HashMap/definition.ts`: `HashMap` (reuses `diffMapEntries` from `@fncts/base/data/Diff/api` with `label: "HashMap"`, `open: "{"`, `close: "}"`, `keyKind: "value"`, and `keyEquals: (ek, ak) => this.config.equals(ak)(ek)` from `this.config: HashEq<K>`).
7. `packages/base/src/collection/immutable/HashSet/definition.ts`: `HashSet` (reuses `diffSetEntries` from `@fncts/base/data/Diff/api` with `label: "HashSet"`, `open: "{"`, `close: "}"`, and `equals: (a, b) => this.config.equals(b)(a)` from `this.config: HashEq<A>`, matching `HashSet/api.ts`).

### 5. `packages/base/src/data/Diff/render.ts` (new)

Pure `ShowDoc` renderer (following `packages/base/src/data/Showable/render.ts` pipeable convention):

```ts
export interface DiffRenderOptions {
  readonly contextLines?: number; // default: 3
}

/**
 * @@ pipeable fncts.DiffResult render
 */
export function render(options?: DiffRenderOptions): (self: DiffResult) => ShowComputation;

export function renderDiffResult(
  result: DiffResult,
  options?: DiffRenderOptions,
): ShowComputation;
```

Because `tsplus` rewrites `DiffResult.identical(...)` and `result.hasChanges` directly to `DiffResult/constructors` and `DiffResult/api`, core `definition.ts` files never pull in `Diff/render.ts` unless `result.render(...)` is called.

Uses `ShowDoc`, `ShowGroup`, and the existing state-threaded container helpers in `packages/base/src/data/Showable/formatter.ts` (`withConfig`, `Pure.getsPure`, `Pure.put`, `Pure.update`, and `formatBlock`):
- `"success"` for `- ` (expected / removed)
- `"error"` for `+ ` (actual / added)
- `"dim"` for collapse notices such as `... N unchanged lines ...` and collection truncation trailers such as `... N more items`
- Unstyled `"  "` prefix for unchanged context items
- **Container depth limit:** before expanding a `Record`, `Sequence`, or `Set` container, check `state.depth > config.depth` (matching `formatBlock` semantics). When exceeded, emit `[${label ?? "Object" | "Array" | "Set"}]` styled `"special"` without traversing children. Otherwise increment `state.depth` by 1 while rendering child entries and restore `prevDepth` afterward.
- **Collection length limit (changes prioritized over context):** after context collapsing on `Sequence`, `Set`, `Record`, or `Lines`, cap visible entries at `limit = Math.max(0, config.maxArrayLength)`. If `visible.length > limit`:
  - If `limit === 0`, emit zero entries plus the truncation trailer.
  - Otherwise, allocate slots to changed entries (`Remove`, `Add`, `Change`) first in original order.
  - Only if remaining slots exist (`limit - selectedChanges > 0`), fill them with context entries (`Keep`, collapse notices), preferring context adjacent to selected changes.
  - Render the selected entries in original order and append a `"dim"` trailer using singular/plural forms (`... 1 more item` / `... N more items`, `... 1 more entry` / `... N more entries`, or `... 1 more line` / `... N more lines`, never literal `item(s)`).
- **Line escaping:** when rendering `DiffResult.Lines`, escape C0/C1 control characters (`[\x00-\x1f\x7f-\x9f]`) in every `LineDiffOp.line` using `escapeFn` from `packages/base/src/data/Showable/util.ts` before building `ShowDoc.text` / `ShowDoc.styled` nodes, so embedded terminal control sequences such as `\u001b[2J` cannot clear or recolor test output (including when `colors: false`). When `result.escapeBackslashes !== false` (the default for raw string diffs), also escape literal backslashes (`\` -> `\\`, using `/[\x00-\x1f\x5c\x7f-\x9f]/g`) so raw strings like `"x".repeat(81) + "\u001b"` and `"x".repeat(81) + "\\x1b"` remain visibly distinct; when `result.escapeBackslashes === false` (used by `Showable` fallback diffs), escape only control characters so already-formatted text is not double-escaped.
- **Key formatting:** `RecordDiffEntry` with `keyKind: "value"` formats `entry.key` through `formatValue(entry.key)` using the caller's `ShowConfig`; `keyKind: "property"` (or omitted) formats property keys as JS object keys.
- Respects `ShowConfig` (`colors`, `depth`, `maxArrayLength`, `maxStringLength`) across both containers and leaf values.
- Collapses runs of unchanged lines/entries longer than `2 * contextLines`, keeping `contextLines` before and after each change (and `contextLines` at start/end only when adjacent to a change).

### 6. `packages/test/src/data/AssertionMeta.ts` (new)

Pure structural metadata union with zero dependency on `TestRenderer`:

```ts
import type { AssertionIO } from "../control/AssertionIO/definition.js";
import type { Diff } from "@fncts/base/data/Diff";

export const enum AssertionMetaTag {
  Equality = "Equality",
  Negation = "Negation",
  Label = "Label",
  Combinator = "Combinator",
}

export interface EqualityMeta {
  readonly _tag: AssertionMetaTag.Equality;
  readonly expected: unknown;
  readonly diff?: Diff<any>;
}

export interface NegationMeta {
  readonly _tag: AssertionMetaTag.Negation;
  readonly inner: AssertionIO<any>;
}

export interface LabelMeta {
  readonly _tag: AssertionMetaTag.Label;
  readonly inner: AssertionIO<any>;
  readonly label: string;
}

export interface CombinatorMeta {
  readonly _tag: AssertionMetaTag.Combinator;
  readonly op: "&&" | "||";
  readonly left: AssertionIO<any>;
  readonly right: AssertionIO<any>;
}

/**
 * @@ type fncts.test.data.AssertionMeta
 * @@ companion fncts.test.data.AssertionMetaOps
 */
export type AssertionMeta = EqualityMeta | NegationMeta | LabelMeta | CombinatorMeta;

/**
 * @@ type fncts.test.data.AssertionMetaOps
 */
export interface AssertionMetaOps {}

export const AssertionMeta: AssertionMetaOps = {};
```

Exports static constructors (`@@ static fncts.test.data.AssertionMetaOps equality`, `negation`, `label`, `combinator`), fluent type guards (`@@ fluent fncts.test.data.AssertionMeta isEquality`, `isNegation`, `isLabel`, `isCombinator`), and exhaustive matcher (`@@ pipeable fncts.test.data.AssertionMeta match`).

### 7. `AssertionIO` and `Assertion` updates

- `packages/test/src/control/AssertionIO/definition.ts`: add optional `readonly meta?: AssertionMeta` parameter to `AssertionIO` constructor.
- `packages/test/src/control/AssertionIO/api.ts`: attach `AssertionMeta.combinator("&&" | "||", self, that)` in `and` and `or`, attach `AssertionMeta.label(self, label)` in `label`, and accept optional `meta?: AssertionMeta` in `assertionDirect`.
- `packages/test/src/control/Assertion/definition.ts`: forward optional `readonly meta?: AssertionMeta` to `super(render, (actual) => IO.succeedNow(run(actual)), meta)`.
- `packages/test/src/control/Assertion/api.ts`:
  - Add optional `meta?: AssertionMeta` to `assertion` (`Assertion.make`) and `assertionDirect` (`Assertion.direct`).
  - Add `Assertion.equality`:
    ```ts
    /**
     * @@ static fncts.test.AssertionOps equality
     */
    export function equality<A>(
      name: string,
      expected: A,
      run: (actual: A) => boolean,
      diff?: Diff<A>,
    ): Assertion<A> {
      return Assertion.make(
        name,
        [RenderParam(expected)],
        run,
        AssertionMeta.equality(expected, diff),
      );
    }
    ```
  - Update `strictEqualTo(expected: unknown)`, `deepEqualTo<A>(expected: NoInfer<A>, diff?: Diff<A>)`, and `equals<A>(expected: A, E: Eq<A>, diff?: Diff<A>)` to use `Assertion.equality`.
  - Attach `AssertionMeta.negation(assertion)` in `not`, `AssertionMeta.label(self, label)` in `label`, and `AssertionMeta.combinator("&&" | "||", self, that)` in `and` and `or`.
- `packages/test/src/data/AssertionValue/api.ts`:
  - Update `isSameAssertionAs` to use exact assertion-instance identity (`self.assertion.value === that.assertion.value`) for traversal termination and deduplication in `packages/test/src/api.ts` (`traverseResultLoop`). This terminates self-referential leaf assertions while preserving arbitrarily nested identically rendered wrappers (for example, three nested `Assertion.rec("same", [RenderParam(2)], ..., (n) => Just(n))` wrappers around `Assertion.equality("same", 2, predicate)`) so inner equality metadata always reaches the renderer.

### 8. `packages/test/src/control/TestRenderer/diff.ts` (new)

Orchestrates equality diff rendering:

```ts
export const LONG_STRING_DIFF_THRESHOLD = 80;

export interface EqualityDiffOptions {
  readonly showDiff?: boolean;
  readonly diffContextLines?: number;
}

export function isCompactPrimitive(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint" ||
    typeof value === "symbol" ||
    (typeof value === "string" && !value.includes("\n") && value.length <= LONG_STRING_DIFF_THRESHOLD)
  );
}

export function formatEqualityAssertion(
  expected: unknown,
  actual: unknown,
  isNegated: boolean,
  diff: Diff<any> | undefined,
  options?: EqualityDiffOptions,
): ShowComputation;
```

Decision flow inside `formatEqualityAssertion`:
1. If `isNegated` is `true`, render `Expected not:` (`"success"`) + indented `expected` and `Actual:` (`"error"`) + indented `actual`.
2. If `options?.showDiff === false`, render `Expected:` (`"success"`) + indented `expected` and `Actual:` (`"error"`) + indented `actual`.
3. Compute `rawResult`:
   - If `diff !== undefined`, call `diff.run(expected, actual)`.
   - Otherwise, call `Diff.unknown.run(expected, actual)`.
4. **If `!rawResult.hasChanges`** (`Identical` or an all-`Keep` `Record`/`Sequence`/`Lines`/`Set`):
   - Format `expected` and `actual` via `Showable` with `compact: false` and render both with `colors: false` to obtain `formattedExpected` and `formattedActual`.
   - If `formattedExpected === formattedActual` (for example, distinct `{ a: 1 }` objects under `strictEqualTo` or `-0` vs `+0`), render compact `Expected:` / `Actual:` plus a `"dim"` hint: `"Both values display the same text. Review whether the assertion requires the same object or uses a custom equality rule (Eq)."`.
   - Else (for example, a case-insensitive `Diff<string>` on `"FOO"` vs `"foo"`), render compact `Expected:` / `Actual:` plus a `"dim"` note: `"The diff reported no differences, but the assertion failed."`. Do NOT emit the identical-display hint.
5. **Else (`rawResult.hasChanges === true`):**
   - If `rawResult._tag === DiffResultTag.Different`:
     - **Raw differing-string check (before `Showable` truncation):** if `typeof expected === "string" && typeof actual === "string" && expected !== actual`:
       - If `isCompactPrimitive(expected) && isCompactPrimitive(actual)`, render compact `Expected:` / `Actual:`.
       - Otherwise (either contains `\n` or `length > LONG_STRING_DIFF_THRESHOLD`), diff their raw text directly via `Diff.string.run(expected, actual)` and render `- Expected` (`"success"`) / `+ Actual` (`"error"`) followed by `rawStringDiff.render({ contextLines: options?.diffContextLines })`. This prevents `maxStringLength` truncation (for example, `"x".repeat(100) + "a"` vs `"x".repeat(100) + "b"`) from collapsing two differing long strings into identical displays.
     - Otherwise (non-string `Different`):
       - Format `expected` and `actual` via `Showable` with `compact: false` and render both with `colors: false` to obtain `formattedExpected` and `formattedActual`.
       - If `formattedExpected === formattedActual`, render compact `Expected:` / `Actual:` plus the `"dim"` identical-serialization hint.
       - Else if `isCompactPrimitive(expected) && isCompactPrimitive(actual)`, render compact `Expected:` / `Actual:`.
       - Else (any structured or non-primitive value including single-line objects such as `new Date(0)` vs `new Date(1)` or `RegExp`, and multi-line formatted values), split `formattedExpected` and `formattedActual` into lines, compute line ops via `runDiffComputation(diffSequence(expectedLines, actualLines, (a, b) => succeedNow(a === b)).map((ops) => DiffResult.lines(ops.map(({ _tag, value }) => ({ _tag, line: value })), { escapeBackslashes: false })))`, and render `- Expected` (`"success"`) / `+ Actual` (`"error"`) followed by `.render({ contextLines: options?.diffContextLines })`.
   - Else (changed structural result: `Lines`, `Sequence`, `Record`, `Set`):
     - If `isCompactPrimitive(expected) && isCompactPrimitive(actual)` (for example, a custom `Diff<string>` returning changed `Lines` for `"foo"` vs `"bar"`), render compact `Expected:` / `Actual:`.
     - Otherwise, render header lines `- Expected` (`"success"`) and `+ Actual` (`"error"`) followed by `renderDiffResult(rawResult, { contextLines: options?.diffContextLines })`. Do NOT short-circuit on equal truncated formatted strings (so `[0, 1]` vs `[0, 2]` with `maxArrayLength: 1` renders its real diff rather than a false identical-serialization hint).

### 9. `ConsoleRenderer.ts` and `formatters.ts`

- `packages/test/src/control/TestRenderer/ConsoleRenderer.ts`:
  - Extend `TestRendererConfig`:
    ```ts
    export interface TestRendererConfig extends Omit<Partial<ShowOptions>, "overrideFormatters"> {
      readonly showSourceSnippet?: boolean;
      readonly snippet?: SourceSnippetOptions;
      readonly showDiff?: boolean;
      readonly diffContextLines?: number;
    }
    ```
  - Pass `{ showDiff: options?.showDiff, diffContextLines: options?.diffContextLines }` to `createTestFormatters(snippets, diffOptions)`.
- `packages/test/src/control/TestRenderer/formatters.ts`:
  - Remove `EQUALITY_ASSERTIONS` and `BOOLEAN_COMBINATORS`.
  - Update `equalityAssertionFormatter` to match `av.assertion.value.meta?._tag === AssertionMetaTag.Equality` and delegate to `formatEqualityAssertion(meta.expected, av.value, ctx.isNegated, meta.diff, diffOptions)`.
  - Update `labelAssertionFormatter` to match `meta?._tag === AssertionMetaTag.Label`, using `meta.label` and `unwrapChainOrWrap(meta.inner, av, ctx, ctx.isNegated)`.
  - Update `negationAssertionFormatter` to match `meta?._tag === AssertionMetaTag.Negation`, using `unwrapChainOrWrap(meta.inner, av, ctx, !ctx.isNegated)`.
  - Update `booleanCombinatorFormatter` to match `meta?._tag === AssertionMetaTag.Combinator`, keeping the existing `ctx.chain` tail rendering.

## Data Models & Error/Edge-Case Handling

- **Cycles and recursion depth:** `DiffState` records active `[expected, actual, comparator]` entries on `stack` AND `DiffConfig` enforces an internal traversal-depth limit (`DEFAULT_MAX_DIFF_DEPTH = 100`, overridable via `options.maxDepth`). Repeated pairs return immediately, and chains deeper than `maxDepth` (such as two distinct 20,000-deep object chains closing into cycles) return `DiffResult.different(expected, actual)` before overflowing the JS call stack.
- **Getters:** `getDiffableMethod` inspects property descriptors via `Object.getOwnPropertyDescriptor` up the prototype chain, avoiding getter invocation side effects.
- **Large and nested inputs:** `diffSequence` trims common prefixes and suffixes first (explicitly charging 1 unit against `DiffState.remainingBudget` before every prefix and suffix comparison, trimmed lengths `N'` and `M'`), admits the DP matrix with `N' * M' <= effectiveMaxMatrixSize` and the read-only check `state.remainingBudget >= N' * M'` (without upfront reservation), charges 1 unit per cell, steps inner `equals` computations through `config.runStep`, and aborts the matrix immediately to linear remove-then-add hunks (keeping only already-confirmed prefix/suffix items as `Keep`) if `state.remainingBudget < 0` during trimming or mid-matrix. Because `Diff<A>.diff` and `[Symbol.diff]` return `DiffComputation`, both `Diff.unknown` and explicit compositions like `Diff.array(Diff.array())` share one `DiffState` and `DiffConfig` natively. Minimal edit scripts are guaranteed only when `N' * M' <= effectiveMaxMatrixSize` and comparison completes without budget exhaustion or depth truncation.
- **Special numbers:** `Object.is` distinguishes `NaN` (equal to `NaN`) and `-0` vs `+0` (unequal). For `-0` vs `+0` or distinct object references under `strictEqualTo`, the identical-serialization check catches equal rendered strings and emits the dim hint.
- **Circular imports (`dpdm`):**
  - `packages/base/src/control/Pure/core.ts`, `packages/base/src/data/Diff/DiffResult/*`, `env.ts`, `definition.ts`, `lcs.ts`, and `api.ts` have zero runtime imports of `Showable`, `Pure/api.ts`, `Pure/runtime.ts`, `Environment/api.ts`, or any `fncts` collection/ADT module (`Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, `Either`).
  - `Diff/env.ts` reads `DiffConfigTag` from `Environment<DiffConfig>` via `env.map[Symbol.iterator]()` using `import type { Environment }`, and `Diff/lcs.ts` executes inner `equals` steps via `config.runStep` injected by `Diff/run.ts`.
  - Only `packages/base/src/data/Diff/run.ts` imports `Environment` and `Pure/runtime.ts`, and only `packages/base/src/data/Diff/render.ts` (and the `@fncts/base/data/Diff` barrel) depends on `Showable`.
  - Core `fncts` types implement `[Symbol.diff]` directly in their own `definition.ts` files and MUST import from the leaf modules (`@fncts/base/control/Pure/core`, `@fncts/base/data/Diff/env`, `@fncts/base/data/Diff/DiffResult/constructors`, `@fncts/base/data/Diff/api`) rather than `@fncts/base/data/Diff` barrel, `@fncts/base/data/Diff/run`, or `Pure.*` companion auto-imports from `Pure/api.ts`.
  - Verify both the source dependency graph (`pnpm --filter @fncts/base circular`) and the compiler-generated ESM dependency graph after `pnpm build` so `tsplus` rewrites do not re-introduce a cycle through any barrel.
  - `packages/test/src/data/AssertionMeta.ts` uses `import type` only, matching `data/RenderParam/definition.ts`.
  - `packages/test/src/control/TestRenderer/diff.ts` imports from `@fncts/base/data/Diff` and `@fncts/base/data/Showable` only.
- **Non-Node runtimes:** Neither `Diff` nor `TestRenderer/diff.ts` touches `process`, `node:fs`, or `node:path`. Color detection continues to guard `typeof process === "undefined"` in `ConsoleRenderer.ts`.
- **Short primitives vs structured/long values:** `isCompactPrimitive(expected) && isCompactPrimitive(actual)` (`null`, `undefined`, `number`, `boolean`, `bigint`, `symbol`, and single-line strings with `length <= 80`, `LONG_STRING_DIFF_THRESHOLD = 80`) render compact `Expected:` / `Actual:`. All other `Different` values — including single-line non-primitives such as `new Date(0)` vs `new Date(1)` or `RegExp`, multi-line values, and strings with `\n` or `length > 80` — MUST render unified `- Expected` / `+ Actual` diff lines.

## Testing Strategy

1. **`packages/base/test/data/Diff.test.ts` (new):**
   - Primitives, `NaN`, `-0` vs `+0`.
   - Single-line and multi-line strings.
   - Arrays (insertions, deletions, nested object changes).
   - Custom element `Diff<A>` composed inside `Diff.array` where custom diff and `Equatable.deepEquals` disagree (e.g., case-insensitive `Diff<string>` on `["A", "B"]` vs `["a", "b"]` produces `Identical`; `["A", "C"]` vs `["a", "b"]` keeps `"A"` and diffs `"C"` vs `"b"`).
   - Plain objects (added, removed, changed, kept keys, missing vs `undefined`).
   - `Map` (distinct object keys with colliding formatted displays, reordered entries normalizing to `Identical`, custom `keyDiff` matching each actual entry at most once).
   - `Conc`, `List`, `Vector`, `HashMap`, `HashSet`, `Maybe`, `Either` (including asserting `isDiffable(value) === true` and verifying structured diffing through `Diff.unknown` dispatches via `[Symbol.diff]`), plus custom case-insensitive `HashEq<string>` tests for `HashSet` (`"A"` vs `"a"` -> `Identical`, `["A", "B"]` vs `["a", "C"]` keeps `"A"` and diffs `"B"` -> `"C"`) and `HashMap` (keys `"A"` and `"a"` match and diff their values).
   - Custom `Diff<A>` combinators (`make`, `struct`, `array`, `iterable`, `map`, `set`, `string`, `contramap`).
   - Normalization of unchanged structural results (`Sequence`, `Record`, `Set`, `Lines` with `!hasChanges`) to `Identical`.
   - Custom `[Symbol.diff]` protocol (including getter-safety: getter is not invoked).
   - Cyclic objects, arrays, and deeply nested cycles (two distinct 20,000-deep object chains closing into cycles passed to `Diff.unknown`, plus an explicit small `maxDepth` test) terminate without `RangeError` stack overflow.
   - Trimmed-length LCS cutoff boundaries and shared work budget: prefix/suffix trimming explicitly charges every `equals` call (100 equal numbers with `maxBudget: 5` invokes `equals` at most 5 times and degrades cleanly); two 1,000-item sequences differing at one middle element (`N' * M' = 1 <= 250_000`) produce the minimal diff; `500 * 500 = 250_000` uses DP minimal diff; `500 * 501 = 250_500` falls back to linear remove-then-add while keeping common prefix/suffix; mid-matrix exhaustion on reordered, separately allocated objects (where `remainingBudget() >= N' * M'` admits the matrix initially, but recursive element comparisons exhaust the budget mid-matrix) aborts cleanly to linear remove-then-add hunks rather than treating exhaustion as inequality; nested 400×400 disjoint arrays terminate quickly via both `Diff.unknown` and explicit `Diff.array(Diff.array())` (plus an explicit small `maxBudget` test on composed `Diff.array(Diff.array())` and `Diff.array(Diff.struct(...))`).
   - `renderDiffResult` with `colors: false` and `colors: true`, line escaping on multiline strings containing `\u001b[2J` (no raw `\u001b` emitted when `colors: false`), raw-string backslash distinction (`"x".repeat(81) + "\u001b"` vs `"x".repeat(81) + "\\x1B"` render distinct lines with `escapeBackslashes !== false`, while `escapeBackslashes: false` preserves already-formatted backslashes without double-escaping), context collapsing with custom `contextLines`, container depth truncation on a deeply nested `Record` with only primitive leaves (`depth: 1`), `maxArrayLength` truncation on a large `Sequence` of changed primitive numbers, `maxArrayLength: 1` (and `2`) with retained unchanged context immediately before the only change still displaying the changed entry, and `keyKind: "value"` key formatting under caller `ShowConfig`.
2. **`packages/test/test/renderer.test.ts`:**
   - Update structured object equality tests (`{ a: 1 }` vs `{ a: 2 }`, nested objects with `depth`/`colors`) to verify unified diff output (`- Expected`, `+ Actual`, `- a: 1`, `+ a: 2`, ANSI colors when `colors: true`, plain when `colors: false`).
   - Test container depth limit (`depth: 1`) on nested primitive-leaf `Record` diff, `maxArrayLength` truncation on a large primitive `Sequence` diff, and `maxArrayLength: 1` with retained unchanged context before the only change showing the changed entry.
   - Verify custom equality assertion created with `Assertion.equality` under an arbitrary name (e.g., `matchesSnapshot` or `equalById`) renders unified diffs without registering a formatter.
   - Verify explicit `Diff<A>` on `deepEqualTo` / `equals` overrides `Symbol.diff` and structural diffing.
   - Verify `[Symbol.diff]` overrides structural diffing and `Showable` fallback.
   - Verify custom `Showable` class without `Symbol.diff` falls back to line-based unified diff over its `compact: false` `Showable` output.
   - Verify single-line non-primitive `Different` values (`new Date(0)` vs `new Date(1)`) render unified `- Expected` / `+ Actual` diff output rather than compact `Expected:` / `Actual:`.
   - Verify long-string boundary around `LONG_STRING_DIFF_THRESHOLD = 80`: lengths 79 (compact), 80 (compact), and 81 (unified diff), plus equal-length strings differing after character 100 (`"x".repeat(100) + "a"` vs `"x".repeat(100) + "b"` with default `maxStringLength: 100`) rendering a unified diff rather than the identical-serialization hint.
   - Verify multiline strings containing terminal escape codes (`\u001b[2J`) escape control characters cleanly with no raw `\u001b` byte when `colors: false`, that `"x".repeat(81) + "\u001b"` vs `"x".repeat(81) + "\\x1B"` produce visibly distinct diff lines, and that already-formatted `Showable` fallback lines containing backslashes are not double-escaped.
   - Verify three nested identically rendered `Assertion.rec("same", [RenderParam(2)], ..., (n) => Just(n))` wrappers around `Assertion.equality("same", 2, predicate)` preserve the inner equality assertion through `traverseResult` (`isSameAssertionAs` exact instance identity) and render an equality diff rather than generic output.
   - Verify `[0, 1]` vs `[0, 2]` with `maxArrayLength: 1` renders its real unified diff (`- 1`, `+ 2`) rather than the identical-serialization hint.
   - Verify a custom `Diff<string>` returning changed `DiffResult.lines(...)` for `"foo"` vs `"bar"` renders compact `Expected:` / `Actual:` (consistent with `R5.4`).
   - Verify failed `strictEqualTo` on two distinct 20,000-deep cyclic object chains renders cleanly without throwing a stack overflow.
   - Verify `strictEqualTo({ a: 1 })` on a distinct `{ a: 1 }` object renders the dim identical-serialization hint.
   - Verify a custom `Diff<string>` returning `Identical` on visibly different strings (`"FOO"` vs `"foo"`) and a custom `Diff` returning an all-`Keep` `Record` on visibly different objects emit the no-differences-reported note instead of the identical-serialization hint.
   - Verify `showDiff: false` disables diff output and renders `Expected:` / `Actual:`.
   - Verify `diffContextLines` controls unchanged context collapsing.
   - Verify negated equality (`not(deepEqualTo(...))`, `deepNotEqualTo(...)`) renders `Expected not:` and `Actual:` with no diff.
   - Verify nested `isJust`, `every`, `label`, and `&&` / `||` combinators render diffs indented inside outer chains via `AssertionMeta`.
   - Verify non-Node safety (`globalThis.process = undefined`).
3. **Validation commands:**
   - `pnpm build`
   - `pnpm --filter @fncts/base circular && pnpm --filter @fncts/test circular`
   - Check compiler-generated ESM dependency graph for cycles (e.g., `pnpm -w run org:dpdm --exit-code circular:1 --circular packages/base/build/esm/index.js` or over `packages/base/build/esm/**/*.js`)
   - `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run && CI=1 pnpm --filter @fncts/test test run`
