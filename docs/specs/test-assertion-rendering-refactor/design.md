# Design: Test assertion rendering, LogLine, and ConsoleRenderer refactor

Status: Approved design. Ready for implementation.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).

## Overview

This design replaces the legacy `LogLine` and assertion-rendering stack in `packages/test` with a unified, extensible pipeline built on `ShowDoc` and `Showable` from `packages/base`. Assertions stay purely data-driven (`RenderFunction` and `RenderInfix`), `assert` and `assertIO` capture call-site traces via `__tsplusTrace`, a `SourceSnippet` helper resolves and formats offending source lines with graceful fallback, and all test output renders in a single pass through `Showable`'s `Formatter` pipeline and `ShowDoc.render(config)`.

Vitest (`packages/test/src/vitest.ts`) is the primary runner target. `LogLine`, `ExecutionResult`, `ConsoleRenderer`, `DefaultTestReporter`, and `SummaryBuilder` are simplified to delegate directly to `ShowDoc` and `ShowConfig` so `AbstractRunnableSpec` and `DefaultRunnableSpec` keep compiling without maintaining duplicate layout or ANSI-formatting code.

## Architecture

```
assert(assertion, __tsplusTrace) / assertIO(assertion, __tsplusTrace)
  │   (packages/test/src/api.ts)
  ▼
traverseResult(value, assertResult, assertion, sourceLocation)
  │   populates root AssertionValue.sourceLocation = Maybe<TraceElement>
  │   stores Cons<AssertionValue<any>> inner-to-outer (head = innermost, last = root)
  ▼
TestResult = FreeBooleanAlgebra<FailureDetailsResult>
  │
  ├──► packages/test/src/vitest.ts (runTest / runTestIO)
  │      └─► createTestFailureError(result): UIO<Error>
  │            ├─► ConsoleRenderer.renderTestResult(result): UIO<string>
  │            └─► resolveTracePath(location.fileName): UIO<Maybe<string>>
  │                  └─► pure formatErrorStack(error.stack, location, resolvedPath)
  │
  └──► DefaultTestReporter / SummaryBuilder / AbstractRunnableSpec (UIO)
         └─► ConsoleRenderer.render / renderSingle (ExecutionResult with ShowDoc): UIO<...>
                │
                ▼  (IO boundary: all file/env reads completed before pure formatting)
         resolveSourceSnippets(locations, config.snippet): UIO<ReadonlyMap<string, ShowDoc>>
         resolveTestShowConfig(config, snippets): UIO<ShowConfig>
                │
                ▼  (pure Showable pipeline)
         createShow({
           ...omit(showOptions, "overrideFormatters"),
           formatters: [...custom, ...registered, ...createTestFormatters(snippets)],
         })
                │   (packages/base/src/data/Showable appends defaultFormatters once)
                ├─► FailureDetailsResult formatter
                │     ├─► GenFailureDetails formatter (iterations + 1, singular/plural)
                │     └─► FailureDetails formatter
                │           ├─► reverses failureDetails.assertion once (outer-to-inner)
                │           ├─► looks up pre-resolved SourceSnippet in snippets map
                │           └─► wraps AssertionValue + AssertionFormatterContext in AssertionFormatInput:
                │                 1. Custom user formatters (highest precedence)
                │                 2. Equality formatter (deepEqualTo / strictEqualTo / equals)
                │                 3. Label / negation / boolean combinator formatters (:, not, &&, ||)
                │                 4. Recursive assertion formatter (Assertion.rec chain)
                │                 5. Generic fallback (<actual> did not satisfy <render>)
                ├─► Unified Render & RenderParam formatters (formatRender / formatRenderParam)
                └─► Showable defaultFormatters (appended once by resolveShowConfig)
                │
                ▼
         ShowDoc.render(showConfig)  (single pass: Indent, Block, Lines, Styled, ANSI widths)
```

## Key Decisions

### Decision 1: Extend `ShowDoc` and `ShowGroup` in `packages/base` vs parallel AST in `packages/test`

**Context:** `ShowDoc` currently has `Text | Styled | Concat | Lines | Block` (no delimiter-free indentation node) and a fixed 12-member `ShowGroup` union without diagnostic styles (`error`, `success`, `warning`, `info`, `primary`, `bold`, `underline`).

**Options Considered:**
1. Extend `packages/base/src/data/Showable` with `ShowDoc.indent` and diagnostic `ShowGroup` entries. Pros: single document AST, single layout renderer, zero duplication. Cons: small additive runtime change to `@fncts/base`, adds an `Indent` case to `ShowDoc.match`, and requires complete `ShowStyle` literals (defined as `Record<ShowGroup, (s: string) => string>`) to include the seven new keys.
2. Keep `packages/base` untouched and define a thin `LogDoc`/`LogLine` AST in `packages/test` that embeds `ShowDoc`. Pros: no changes to `@fncts/base`. Cons: maintains two parallel document models and complicates nesting styled `Showable` values inside indented test diagnostics.

**Decision:** Option 1.

**Rationale:** Adding `Indent` and diagnostic `ShowGroup` entries to `Showable` is minimal, strictly additive at runtime, and lets `packages/test` reuse `ShowDoc.render(config)` directly in one pass without a parallel AST.

### Decision 2: Data-driven `Assertion` + `Showable` `Formatter` pipeline vs render hooks on `Assertion`

**Context:** New assertions must render cleanly without modifying renderer internals.

**Options Considered:**
1. Keep `Assertion` and `AssertionIO` purely data-driven (`Render` AST) and dispatch custom rendering via an extensible `Showable` `Formatter` pipeline. Pros: separates data from presentation, reuses `Showable`'s existing `Formatter` abstraction and `ShowConfig`, allows third parties to override or customize rendering without editing assertion definitions. Cons: formatters need reliable type-id guards on test data types.
2. Add a `renderDoc` hook directly on `Assertion`/`AssertionIO`. Pros: co-locates rendering with assertion definition. Cons: couples assertion constructors to rendering and prevents consumers from overriding how built-in assertions render.
3. Attach a structured diagnostic payload (`expected`/`actual`/`diff`) to `Assertion.run`. Pros: rich failure data. Cons: requires rewriting every assertion constructor return type and diverges from `FreeBooleanAlgebra<AssertionValue<A>>`.

**Decision:** Option 1.

**Rationale:** Keeping `Assertion` data-driven matches the existing `Render`/`RenderParam` architecture and integrates cleanly with `Showable`'s `Formatter` pipeline, where custom formatters simply prepend ahead of `createTestFormatters(snippets)`.

### Decision 3: Own full failure output + filtered stack in `vitest.ts` vs attaching `actual`/`expected`

**Context:** Vitest can render its own native diff if thrown errors expose `actual` and `expected`.

**Options Considered:**
1. Render the complete failure message via `ShowDoc` into `Error.message` and preserve a filtered `Error.stack` without attaching `actual`/`expected`. Pros: consistent `Showable`-powered formatting, no duplicate diff output from Vitest, clean pointer to the failing test call. Cons: does not use Vitest's built-in diff widget.
2. Render `ShowDoc` output AND attach `actual`/`expected` on the thrown `Error`. Pros: enables Vitest's native diff. Cons: duplicates expected/actual output in two different formats (one from `Showable`, one from Vitest).

**Decision:** Option 1.

**Rationale:** Owning the full message avoids confusing duplicate output and keeps `Showable` formatting authoritative for `fncts` data structures (`Conc`, `HashMap`, `Maybe`, `Either`, `Cause`, etc.).

### Decision 4: Traceability via `__tsplusTrace`, `TraceElement`, `SourceSnippet`, and synthesized/filtered stack

**Context:** `AssertionValue` already declares `expression` and `sourceLocation` fields, but `assert`/`assertIO` never populate them, and `vitest.ts` sets `error.stack = undefined`. In addition, when `vitest.ts` constructs `new Error(...)` after `test()` has returned (in `runTest`) or inside the effect runtime (in `runTestIO`), the user's `assert(...)` frame is no longer on the live call stack, so filtering alone cannot recover it.

**Options Considered:**
1. Capture `__tsplusTrace` on `assert`/`assertIO`, parse with existing `TraceElement.parse`, discover and invert `tsplus` `traceMap` rules generically in `SourceSnippet` (no hardcoded `@fncts` or `packages` names) with all file and `process.cwd()` reads executed inside `IO` via `node:fs/promises`, show explicit labels/chains, and in `vitest.ts` prepend a synthesized stack frame from the pre-resolved `SourceLocation` while filtering internal source and packed `@fncts/test` frames. Pros: reuses existing compiler trace injection, `TraceElement.parse`, and `tsplus.config.json`; works in any repository layout; keeps `Showable` formatting completely pure; points Vitest directly to the failing test file and line even after `test()` returns or inside `IO`. Cons: rendering entry points return `UIO<...>`.
2. Rely solely on JS stack traces. Pros: simpler. Cons: misses `tsplus` trace mapping, cannot recover returned/effect-runtime frames, and shows no source snippet or nested assertion context.

**Decision:** Option 1.

**Rationale:** All four traceability signals complement each other and reuse existing repository infrastructure (`__tsplusTrace`, `TraceElement.parse`, `packages/config/tsplus.config.json`).

### Decision 5: Focus on `vitest.ts` and simplify `LogLine` / `DefaultTestReporter` / `ConsoleRenderer`

**Context:** All active test suites in this repository run via `@fncts/test/vitest`. `DefaultTestReporter`, `SummaryBuilder`, and `AbstractRunnableSpec` are still exported from `packages/test`.

**Options Considered:**
1. Unify `vitest.ts` onto `ConsoleRenderer.renderTestResult`, back `LogLine` and `ExecutionResult` with `ShowDoc`, and simplify `DefaultTestReporter`/`SummaryBuilder`/`ConsoleRenderer` to delegate to `ShowDoc`. Pros: fixes `vitest.ts` divergence and `runTestIO` bug, removes broken ANSI code in `LogLine`/`ConsoleRenderer`, and keeps standalone spec classes compiling. Cons: changes internal `LogLine` and `ConsoleRenderer` signatures.
2. Keep full backward-compatible `LogLine` / `ConsoleRenderer` APIs. Pros: zero internal breaking changes. Cons: preserves broken `Style.Ansi` and `Line.optimized` code and forces adapter bloat.

**Decision:** Option 1.

**Rationale:** No external package in the monorepo imports `LogLine` or `ConsoleRenderer`, so simplifying them onto `ShowDoc` eliminates dead complexity while keeping all test-author APIs compatible.

## Components and Interfaces

### 1. `packages/base/src/data/Showable/`

- `packages/base/src/data/Showable/ShowDoc/definition.ts`:
  - Add `Indent = "Indent"` to `ShowDocTag`.
  - Add `export interface Indent { readonly _tag: ShowDocTag.Indent; readonly spaces: number; readonly doc: ShowDoc }`.
  - Update `export type ShowDoc = Text | Styled | Concat | Lines | Block | Indent`.
  - Add `/** @@ fluent fncts.ShowDoc isIndent */ export function isIndent(self: ShowDoc): self is Indent`.
- `packages/base/src/data/Showable/ShowDoc/constructors.ts`:
  - Add `/** @@ static fncts.ShowDocOps indent */ export function indent(doc: ShowDoc, spaces = 2): ShowDoc`.
- `packages/base/src/data/Showable/ShowDoc/api.ts`:
  - Handle `ShowDocTag.Indent` in `dim` (return `indent(dim(self.doc), self.spaces)`).
  - Add `Indent: (doc: Indent) => F` case to `match`.
- `packages/base/src/data/Showable/render.ts`:
  - Handle `ShowDocTag.Indent` in `renderDoc`: compute `innerIndent = indent + doc.spaces`, render `doc.doc` with `innerIndent`, and prefix the leading line with `" ".repeat(doc.spaces)` when the node starts on a fresh indented line (i.e. inside `Lines` or after a newline).
- `packages/base/src/data/Showable/styles.ts`:
  - Extend `ShowGroup` with `"error" | "success" | "warning" | "info" | "primary" | "bold" | "underline"`.
  - Add defaults to `defaultShowStyle`: `error: Ansi.red`, `success: Ansi.green`, `warning: Ansi.yellow`, `info: Ansi.cyan`, `primary: Ansi.blue`, `bold: Ansi.bold`, `underline: Ansi.underline`.
  - Compatibility note: `ShowStyle` is `Record<ShowGroup, (s: string) => string>` (`packages/base/src/data/Showable/styles.ts:23`). Callers passing `ShowOptions.styles` (`Partial<ShowStyle>`) stay source-compatible, while any consumer constructing a complete `ShowStyle` literal must add the seven new keys (or spread `defaultShowStyle`).

### 2. `packages/test/src/data/`

Add `Symbol.for(...)` type-id properties and type guards to each data class so `Showable` formatters match reliably:

- `packages/test/src/data/AssertionValue/definition.ts`:
  - Already has `AssertionValueTypeId`. Add `isAssertionValue(u: unknown): u is AssertionValue<unknown>`.
  - Update `sourceLocation: Maybe<TraceElement> = Nothing()` (instead of `Maybe<string>`).
- `packages/test/src/data/AssertionValue/api.ts`:
  - Update `withContext(expr: Maybe<string>, sourceLocation: Maybe<TraceElement>)`.
  - Update `showValue` / helpers to stay consistent with `TraceElement` (or delegate to `formatValue` inside formatters).
- `packages/test/src/data/FailureDetails.ts`:
  - Add `FailureDetailsTypeId`, attach `[FailureDetailsTypeId]` on `FailureDetails`, export `isFailureDetails(u: unknown): u is FailureDetails`.
- `packages/test/src/data/AssertionResult.ts`:
  - Add `FailureDetailsResultTypeId`, attach `[FailureDetailsResultTypeId]` on `FailureDetailsResult`, export `isFailureDetailsResult(u: unknown): u is FailureDetailsResult`.
- `packages/test/src/data/GenFailureDetails.ts`:
  - Add `GenFailureDetailsTypeId`, attach `[GenFailureDetailsTypeId]` on `GenFailureDetails`, export `isGenFailureDetails(u: unknown): u is GenFailureDetails`.
- `packages/test/src/data/Render/definition.ts`:
  - Add `RenderTypeId`, attach `[RenderTypeId]` on `RenderFunction` and `RenderInfix`, export `isRender(u: unknown): u is Render`.
- `packages/test/src/data/RenderParam/definition.ts`:
  - Add `RenderParamTypeId`, attach `[RenderParamTypeId]` on `RenderAssertionIO` and `RenderValue`, export `isRenderParam(u: unknown): u is RenderParam`.
- `packages/test/src/data/LogLine/`:
  - Simplify `Fragment`, `Line`, `Message`, `Style`, and `api.ts` to be backed by `ShowDoc` (converting style helpers `info`, `error`, `warn`, `primary`, `detail`, `fr`, `dim`, `bold`, `underlined`, `sp` to produce `ShowDoc` nodes using the new `ShowGroup` values). Remove duplicate `Style.Ansi` / broken `Line.optimized` logic.
- `packages/test/src/data/ExecutionResult.ts`:
  - Store `doc: ShowDoc` (replacing `lines: List<Line>`), preserving `and`, `or`, `invert`, `withAnnotations`, `resultType`, `label`, `status`, `offset`.

### 3. `packages/test/src/api.ts`

- Update `assert` and `assertIO`:
  ```ts
  export function assert<A>(assertion: Assertion<A>, __tsplusTrace?: string) {
    return (value: A): TestResult => {
      return traverseResult(value, assertion.run(value), assertion, TraceElement.parse(__tsplusTrace));
    };
  }

  export function assertIO<A>(assertion: AssertionIO<A>, __tsplusTrace?: string) {
    return <R, E>(io: IO<R, E, A>): IO<R, E, TestResult> => {
      return Do((_) => {
        const value        = _(io);
        const assertResult = _(assertion.runIO(value));
        return traverseResult(value, assertResult, assertion, TraceElement.parse(__tsplusTrace));
      });
    };
  }
  ```
- Update `traverseResult` to accept optional `sourceLocation: TraceElement = TraceElement.NoLocation` and attach `sourceLocation._tag === "SourceLocation" ? Just(sourceLocation) : Nothing()` to the root `AssertionValue`.
- Chain ordering invariant: `traverseResult` seeds `failureDetails.assertion` with `Cons(rootAssertionValue)`, and `traverseResultLoop` (`packages/test/src/api.ts:21-30`) prepends each inner `AssertionValue` with `Cons(whole, failureDetails.assertion)`. As a result, `failureDetails.assertion` is stored **inner-to-outer** (`head` is the innermost failing assertion and `last` is the outermost root assertion owning `sourceLocation`). Formatters reverse it once before rendering.
- Preserve `AssertionValue.expression` and `AssertionValue.sourceLocation` through `traverseResultLoop` so the outermost and inner nodes retain traceability context.
- Note: Verify under `tsconfig.test.json` that both `value.assert(assertion)` and `assert(assertion)(value)` receive `__tsplusTrace` from `tsplus`.

### 4. `packages/test/src/control/TestRenderer/SourceSnippet.ts` (new)

Responsibilities:
- Zero hardcoded library- or layout-specific names (`@fncts`, `packages`) and zero `node:path` dependency (pure path helpers: `normalizeSlashes`, `dirname`, `resolveRelativePath`, `parentDirs`, `isAbsolutePath`).
- `FileReader`: `(filePath: string) => UIO<Maybe<string>>`.
- `TraceMap`: `Readonly<Record<string, string>>`.
- `getProcessCwd: UIO<Maybe<string>>`: reads `process.cwd()` inside `IO` guarded with `typeof process !== "undefined" && typeof process.cwd === "function"`.
- `defaultFileReader(filePath: string): UIO<Maybe<string>>`: uses `IO.defer` + `process.getBuiltinModule?.("node:fs/promises")` (`fs.readFile(filePath, "utf8")`) via `IO.fromPromise`, mapping errors/defects to `Nothing()` so non-Node bundles never fail at import or call time.
- Generic `tsplus` config discovery (`discoverTraceMap`): walks up `parentDirs(baseDir)` checking `tsplus.config.json` and `tsconfig.{test,build,}.json` (`compilerOptions.tsPlusConfig`, `extends`, and one-hop `references`), strips JSONC comments and trailing commas before parsing, caches results by `cwd` when using `defaultFileReader`, and composes lookup with built-in `IO` combinators (`IO.firstSuccess`, `.orElse`, `IO.fromMaybeNow`, `.maybe`) over internal `FIO<NoSuchElementError, ...>` helpers.
- Generic `traceMap` inversion (`parsePatternTokens` + `invertTraceRule`): tokenizes each pattern regex into literals and top-level capturing groups (handling escapes, character classes, and non-capturing `(?:...)` groups), builds the inverse regex from the replacement template (`$1`, `$2`, ...), reconstructs the path, and anchors any leading unbound root group against the last occurrence of the first following literal in `cwd` so resolution works from nested subdirectories and the workspace root.
- `resolveTracePath(fileName: string, options?: ResolveTracePathOptions): UIO<Maybe<string>>`: returns absolute paths as-is, tries `options.traceMap ?? discoverTraceMap(baseDir, readFile)`, and falls back to `resolveRelativePath(baseDir, fileName)`.
- `renderSourceLocation(location: TraceElement, options?: SourceSnippetOptions): UIO<Maybe<ShowDoc>>`: formats the `file:line:col` header styled `"dim"`, resolves and reads the source file in `IO`, and renders ±`contextLines` (default `2`) with `dim` line numbers, `error` `> ` marker, and `error` `^` caret when `columnNumber` is valid. Returns `Nothing()` for `NoLocation`, or `Just(header)` when the file cannot be read or line is out of bounds.
- `resolveSourceSnippets(locations: Iterable<TraceElement>, options?: SourceSnippetOptions): UIO<ReadonlyMap<string, ShowDoc>>`: deduplicates `SourceLocation`s by `location.show` and pre-resolves each via `renderSourceLocation` in `IO` for pure formatters.

### 5. `packages/test/src/control/TestRenderer/formatters.ts` (new)

Kept strictly pure (zero IO, zero `SourceSnippet` import), linear, functional, and data-driven:

Exports:
- `AssertionFormatterContext`: `{ readonly isNegated: boolean; readonly chain: List<AssertionValue<any>>; readonly renderSourceSnippet: (loc: TraceElement) => ShowDoc | undefined }`.
- `AssertionFormatInput<A = any>`: contextual wrapper carrying `AssertionFormatInputTypeId = Symbol.for("fncts.test.AssertionFormatInput")`, `readonly value: AssertionValue<A>`, and `readonly context: AssertionFormatterContext`, plus `isAssertionFormatInput(u: unknown): u is AssertionFormatInput`. Because `Showable`'s `Formatter.format` receives only `(value: unknown)`, wrapping the current `AssertionValue` with its context lets assertion formatters inspect the enclosing chain, negation state, and snippet renderer without changing `Showable` or relying on global mutable state.
- `makeAssertionFormatter(matcher: string | ((av: AssertionValue<any>) => boolean), format: (av: AssertionValue<any>, ctx: AssertionFormatterContext) => ShowComputation): Formatter`
  - Matches `AssertionFormatInput` directly (using its `value` and `context`), and also falls back to matching a bare `AssertionValue` with a default empty context (`{ isNegated: av.result.value.isSuccess, chain: List.empty(), renderSourceSnippet: () => undefined }`) so standalone `AssertionValue` formatting continues to work.
  - When `matcher` is a string, matches `av.assertion.value.render` when it is a `RenderFunction` with matching `name`.
- Registry helpers for extensibility without modifying renderer internals:
  - `registerAssertionFormatter(formatter: Formatter): void`
  - `unregisterAssertionFormatter(formatter: Formatter): void` (for test isolation)
  - `getRegisteredAssertionFormatters(): ReadonlyArray<Formatter>`
- Pure module-level helpers: `nonEmptyTail`, `firstRenderParam`, `firstSourceLocation`, `joinLines`, `intersperseDoc`, `wrapParens`, `isInfixAssertionParam`, `formatSatisfiedPhrase`, `unwrapChainOrWrap`, `expectedValueFromRender`, `formatHeaderWithChild`, and unified `formatRender` / `formatRenderParam` (no duplicate highlight traversal, no nested ternaries or nested loops).
- All stateless formatters are hoisted to module top-level constants; only `makeFailureDetailsFormatter(renderSourceSnippet)` closes over the snippet lookup function.
- `createTestFormatters(snippets?: ReadonlyMap<string, ShowDoc>): ReadonlyArray<Formatter>`: returns the ordered formatter array:
  1. `failureDetailsResultFormatter`: renders `GenFailureDetails` (when `Just`) followed by `FailureDetails`.
  2. `genFailureDetailsFormatter`: converts the zero-based `details.iterations` index (`packages/test/src/api.ts:135-144`) to a 1-based count (`const count = details.iterations + 1`), renders `Test failed after ${count} iteration${count === 1 ? "" : "s"} with input: ` plus the shrunken input via `formatValue`, and also renders the original input before shrinking when it differs from the shrunken input.
  3. `makeFailureDetailsFormatter(renderSourceSnippet)`: reverses `failureDetails.assertion` once (`const ordered = failureDetails.assertion.reverse`) into **outer-to-inner** order, looks up the pre-resolved `SourceSnippet` from `snippets` for the outermost `SourceLocation` (or first `Just` in `ordered`), and wraps the leading `AssertionValue` with its `AssertionFormatterContext` (`chain: ordered`, `isNegated`, `renderSourceSnippet`) in an `AssertionFormatInput` passed to `formatValue`.
  4. `equalityAssertionFormatter`: matches `RenderFunction` names `"deepEqualTo"`, `"strictEqualTo"`, and `"equals"`. Extracts expected value via `expectedValueFromRender` and renders labeled `Expected:` / `Actual:` indented `ShowDoc` blocks (using `Expected not:` when negated) via `formatValue`.
  5. `labelAssertionFormatter`: handles `RenderInfix` `:` (`assertion : "label"`), peels the wrapper via `unwrapChainOrWrap`, renders the label line, and delegates the child through `AssertionFormatInput`.
  6. `negationAssertionFormatter`: handles `RenderFunction` `"not"`, peels the wrapper via `unwrapChainOrWrap`, flips `isNegated` without double-negating, and delegates through `AssertionFormatInput`.
  7. `booleanCombinatorFormatter`: handles `RenderInfix` `"&&"` and `"||"`, rendering the header via `formatRender` and delegating any inner chain step via `formatHeaderWithChild`.
  8. `recursiveAssertionFormatter`: handles multi-element outer-to-inner `Assertion.rec` chains (`nonEmptyTail(u.context.chain).isJust()`), highlighting the failing sub-assertion (`"warning"`) via `formatRender` and delegating the inner step via `formatHeaderWithChild`.
  9. `genericAssertionFormatter`: fallback for any other `AssertionFormatInput` / `AssertionValue`, rendering `<actual> did not satisfy <render>` (or `satisfied` when negated) using `formatValue` and `formatRender`.
  10. `renderFormatter`: delegates to `formatRender(r)`.
  11. `renderParamFormatter`: delegates to `formatRenderParam(param)`.
- Precedence order passed to `ShowOptions.formatters` inside `ConsoleRenderer`:
  `[...(options?.formatters ?? []), ...getRegisteredAssertionFormatters(), ...createTestFormatters(snippets)]`.
  `Showable`'s `resolveShowConfig` (`packages/base/src/data/Showable/show.ts`) automatically appends `defaultFormatters` once, so `ConsoleRenderer` must NOT append `defaultFormatters` manually.

Note on circular dependencies: `packages/test/src/data/*` modules must NOT import from `packages/test/src/control/TestRenderer/*`. Existing imports such as `packages/test/src/data/RenderParam/api.ts:6` importing `isAssertionIO` from `control/AssertionIO/definition.ts` are unaffected and out of scope.

### 6. `packages/test/src/control/TestRenderer/ConsoleRenderer.ts` and `definition.ts`

Exports:
- `TestRenderer`: `(results: Vector<ExecutionResult>, testAnnotationRenderer: TestAnnotationRenderer) => UIO<Vector<string>>`.
- `TestRendererConfig`: `Omit<Partial<ShowOptions>, "overrideFormatters"> & { readonly showSourceSnippet?: boolean; readonly snippet?: SourceSnippetOptions }`. Omitting `overrideFormatters` prevents callers from accidentally replacing the entire formatter list and disabling assertion rendering.
- `detectColors: UIO<boolean>`: reads `process.env` and `process.stdout.isTTY` inside `IO` (returning `false` when `process` is unavailable or `NO_COLOR` is set, and `true` when running in a TTY or Vitest).
- `resolveTestShowConfig(options?: TestRendererConfig, snippets?: ReadonlyMap<string, ShowDoc>): UIO<ShowConfig>`:
  - Uses `options.colors` if provided or `detectColors` otherwise.
  - Strips any runtime `overrideFormatters`, `showSourceSnippet`, and `snippet` keys defensively and passes `formatters: [...(options?.formatters ?? []), ...getRegisteredAssertionFormatters(), ...createTestFormatters(snippets)]` to `resolveShowConfig`, letting `Showable` append its `defaultFormatters` once.
- `ConsoleRenderer.renderTestResult(result: TestResult, config?: TestRendererConfig): UIO<string>`:
  - Pre-resolves source snippets in `IO` via `resolveSourceSnippets(collectTestResultLocations(result), config?.snippet)` (unless `config?.showSourceSnippet === false`).
  - Resolves `showConfig` via `resolveTestShowConfig(config, snippets)`.
  - Folds the `FreeBooleanAlgebra<FailureDetailsResult>` tree (`Value`, `And`, `Or`, `Not`) into a `ShowDoc` using pure `formatValue` and renders in one pass via `.render(showConfig)`.
- `ConsoleRenderer.render(results: Vector<ExecutionResult>, testAnnotationRenderer: TestAnnotationRenderer, config?: TestRendererConfig): UIO<Vector<string>>` and `ConsoleRenderer.renderSingle(result: ExecutionResult, testAnnotationRenderer: TestAnnotationRenderer, config?: TestRendererConfig): UIO<string>`:
  - Resolve `showConfig` in `IO`, compose suite/test prefix (`+`, `-`, ignored suffix), `result.doc`, and rendered annotations into a single `ShowDoc`, and render with `ShowDoc.render(showConfig)`.

### 7. `packages/test/src/control/DefaultTestReporter/render.ts`, `SummaryBuilder.ts`, and `AbstractRunnableSpec.ts`

- Replace `Line`/`Fragment`/`Message` construction with `ShowDoc` helpers (`ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.lines`, `ShowDoc.concat`, `ShowDoc.indent`).
- Return `UIO<...>` from `DefaultTestReporter.render`, `renderAssertionResult`, `renderAssertionFailureDetails`, `renderFragment`, and `SummaryBuilder.buildSummary`, pre-resolving snippets in `IO` before invoking pure `formatValue`.
- Bind `DefaultTestReporter.render` inside `DefaultTestReporter.report` and `SummaryBuilder.buildSummary` inside `AbstractRunnableSpec.run` so `AbstractRunnableSpec` and `DefaultRunnableSpec` continue to compile and work cleanly.

### 8. `packages/test/src/vitest.ts`

- Keep `formatErrorStack(originalStack: string | undefined, location: SourceLocation | undefined, resolvedPath?: string): string | undefined` pure:
  - Filters remaining frames to drop internal `@fncts/test` frames across both source and packed module paths: `packages/test/(src|dist)/(?:_(?:mjs|cjs)/)?(vitest|api)\.(ts|mjs|cjs)` and `@fncts/test/(vitest|api)`.
  - Prepends `    at ${resolvedPath ?? location.fileName}:${location.lineNumber}:${location.columnNumber}` when `location` is present; if no `location` is available and filtering leaves no frames, preserves the original `error.stack`.
- Unify `runTest` and `runTestIO` failure formatting into `createTestFailureError(result: TestResult): UIO<Error>`:
  - Calls `ConsoleRenderer.renderTestResult(result)` and resolves the captured `SourceLocation` via `resolveTracePath(location.fileName)` inside `IO`.
  - Fixes the existing bug in `runTestIO` that passed `Passed` instead of `Failed`.
  - Does NOT attach `actual` or `expected` to the thrown `Error`.
  - Formats `error.stack` with pure `formatErrorStack`.
- `runTestIO` returns `createTestFailureError(result).flatMap(IO.haltNow)`; `runTest` returns `createTestFailureError(result).flatMap(IO.haltNow).unsafeRunPromise()` on failure.
- Keeps `describe`, `suite`, `it`, `test`, `calledTimes`, and all existing sub-methods (`skip`, `only`, `check`, `checkIO`, `checkAll`, `checkAllIO`, `io`, `io.scoped`, `io.skip`, `io.only`) source-compatible, and exports `formatErrorStack`, `runTest`, and `runTestIO`.

## Data Models

```ts
// packages/base/src/data/Showable/ShowDoc/definition.ts
export const enum ShowDocTag {
  Text = "Text",
  Styled = "Styled",
  Concat = "Concat",
  Lines = "Lines",
  Block = "Block",
  Indent = "Indent",
}

export interface Indent {
  readonly _tag: ShowDocTag.Indent;
  readonly spaces: number;
  readonly doc: ShowDoc;
}

// packages/base/src/data/Showable/styles.ts
export type ShowGroup =
  | "string"
  | "number"
  | "boolean"
  | "bigint"
  | "special"
  | "undefined"
  | "null"
  | "symbol"
  | "date"
  | "regexp"
  | "module"
  | "dim"
  | "error"
  | "success"
  | "warning"
  | "info"
  | "primary"
  | "bold"
  | "underline";

// packages/test/src/control/TestRenderer/formatters.ts
export const AssertionFormatInputTypeId = Symbol.for("fncts.test.AssertionFormatInput");
export type AssertionFormatInputTypeId = typeof AssertionFormatInputTypeId;

export interface AssertionFormatterContext {
  readonly isNegated: boolean;
  readonly chain: List<AssertionValue<any>>;
  readonly renderSourceSnippet: (loc: TraceElement) => ShowDoc | undefined;
}

export class AssertionFormatInput<A = any> {
  readonly [AssertionFormatInputTypeId]: AssertionFormatInputTypeId = AssertionFormatInputTypeId;
  constructor(
    readonly value: AssertionValue<A>,
    readonly context: AssertionFormatterContext,
  ) {}
}

// packages/test/src/control/TestRenderer/SourceSnippet.ts
export type TraceMap = Readonly<Record<string, string>>;

export type FileReader = (filePath: string) => UIO<Maybe<string>>;

export interface ResolveTracePathOptions {
  readonly cwd?: string;
  readonly readFile?: FileReader;
  readonly traceMap?: TraceMap;
}

export interface SourceSnippetOptions extends ResolveTracePathOptions {
  readonly contextLines?: number;
}

// packages/test/src/control/TestRenderer/ConsoleRenderer.ts
export interface TestRendererConfig extends Omit<Partial<ShowOptions>, "overrideFormatters"> {
  readonly showSourceSnippet?: boolean;
  readonly snippet?: SourceSnippetOptions;
}
```

## Error Handling

- Missing or unreadable source files: `SourceSnippet` returns `undefined` for the code frame without throwing, and the renderer still outputs the `file:line:col` location header.
- Non-Node / browser environments: `SourceSnippet` guards both `process` (`typeof process !== "undefined" && typeof process.cwd === "function"`) and `node:fs` access, and `ConsoleRenderer.resolveTestShowConfig` guards `typeof process !== "undefined"` before reading `process.env` or `process.stdout`. When unavailable, color auto-detection defaults to `false` and source snippets fall back to location-only output without throwing.
- Invalid line or column numbers (e.g. negative, `0`, `NaN`, or beyond file length): omit the snippet or caret gracefully rather than throwing or misaligning output.
- Circular references or huge values in assertions: handled automatically by `Showable`'s centralized cycle detection (`<ref *N>` / `[Circular *N]`), `maxArrayLength`, `maxStringLength`, and `depth`.
- Empty or unknown `TestResult` failure (`result.failures` is `Nothing()`): fall back to `"Unknown Test Failure"` as `vitest.ts` does today.
- Over-aggressive stack filtering: if no captured `SourceLocation` is available and stripping internal `@fncts/test` frames would leave zero frames, keep the original stack trace.

## Testing Strategy

1. Unit tests in `packages/base/test/data/showable.test.ts`:
   - `ShowDoc.indent` (default 2 spaces, custom spaces, wrapping `Lines`, wrapping `Block`, nested `Indent`).
   - `isIndent`, `dim` on `Indent`, `match` on `Indent`.
   - All seven new `ShowGroup` styles (`error`, `success`, `warning`, `info`, `primary`, `bold`, `underline`).
2. New Vitest config `packages/test/vitest.config.ts` matching other packages' configs.
3. Unit and integration tests in `packages/test/test/renderer.test.ts`:
   - Traceability: `assert` and `assertIO` capture `__tsplusTrace`, render `file:line:col`, and render a highlighted snippet via `IO` using real workspace `tsplus.config.json` discovery, custom non-`@fncts` / non-`packages` `traceMap` rules, and an injectable `IO` `readFile`.
   - Snippet edge cases: automatic `tsplus.config.json` discovery from package `cwd` and repo root, arbitrary `traceMap` inversion, plain paths, missing file fallback, out-of-range line number, out-of-range column number.
   - Nested assertions and labels:
     - `isJust(deepEqualTo(2))` failing on `Just(1)`: assert exact **outer-before-inner** output order (outer `isJust(...)` before inner equality failure with `Expected: 2` and `Actual: 1`).
     - `isJust(deepEqualTo(2))` failing on `Nothing()`: because `Assertion.rec` takes its `orElse` branch (`packages/test/src/control/Assertion/api.ts:84-96`) and the inner equality assertion never runs, assert the outer failure shows `Nothing()` without fabricating an inner `Expected:` / `Actual:` equality block.
     - Labeled equality `deepEqualTo(2).label("expected count")` failing on `1`: assert both `"expected count"` and `Expected: 2` / `Actual: 1` appear.
     - Negated equality `not(deepEqualTo(2))` (or `deepNotEqualTo(2)`) failing on `2`: assert `Expected not:` and `Actual:` appear.
     - Composed negation and label `not(deepEqualTo(2)).label("count")` failing on `2`: assert `"count"`, `Expected not:`, and `Actual:` appear.
     - Composed negation and label `not(deepEqualTo(2).label("count"))` failing on `2`: assert `"count"`, `Expected not:`, and `Actual:` appear.
   - Built-in formatters: `deepEqualTo`, `strictEqualTo`, `equals`, `not(...)`, `&&`, `||`, `isJust`, `every`, and `GenFailureDetails` (`iterations: 0` renders `"1 iteration"`, `iterations: 1` renders `"2 iterations"`, both with shrinking and without shrinking).
   - Non-Node runtime safety: stub `globalThis.process = undefined` (restoring in `finally`) and verify `SourceSnippet` and `ConsoleRenderer.renderTestResult` succeed without throwing, default to `colors: false`, and produce location-only output.
   - `ShowConfig` integration: `colors: false` vs `colors: true`, `breakLength`, and `depth` propagate into nested values, and `Showable`'s `defaultFormatters` are appended once.
   - Extensibility: define a custom `Assertion.make("matchesRegex", ...)` and a custom `makeAssertionFormatter` that reads `AssertionFormatterContext`, verify output via both `TestRendererConfig.formatters` and `registerAssertionFormatter` (cleaning up with `unregisterAssertionFormatter`).
   - `vitest.ts` integration: verify thrown `Error` contains rendered `ShowDoc` output, omits `actual`/`expected` properties, and has a `stack` pointing to the actual test file and line number while dropping both source (`packages/test/src/...`) and packed (`packages/test/dist/_mjs/...`) internal frames.
   - Standalone reporter integration: build an `ExecutedSpec` containing one passing test, one failing test, and one ignored test (with annotations); run `DefaultTestReporter.render`, `ConsoleRenderer.render`, and `SummaryBuilder.buildSummary`; assert rendered statuses, annotations, and summary counts (`1` passed, `1` failed, `1` ignored).
4. Validation commands (per `AGENTS.md`):
   - `pnpm build`
   - `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
   - `CI=1 pnpm --filter @fncts/test test run`
   - `CI=1 pnpm --filter @fncts/schema test run`
   - `pnpm --filter @fncts/base --filter @fncts/test lint`
   - `pnpm --filter @fncts/test circular`
