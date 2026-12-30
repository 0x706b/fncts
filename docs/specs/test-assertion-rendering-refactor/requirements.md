# Requirements: Test assertion rendering, LogLine, and ConsoleRenderer refactor

Status: Approved design. Ready for implementation.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).

## Goal and scope

Refactor `LogLine`, `ConsoleRenderer`, and the assertion-rendering pipeline in `packages/test` onto a unified, extensible pipeline built on `ShowDoc` and `Showable` from `packages/base`. Failed assertions must be easy to read in Vitest and must point directly back to the failing assertion in the original test file.

In scope:

- Small, backward-compatible additions to `packages/base/src/data/Showable`: add a delimiter-free `ShowDoc.indent` node (`Indent`) and diagnostic `ShowGroup` entries (`"error" | "success" | "warning" | "info" | "primary" | "bold" | "underline"`).
- Traceability in `packages/test`: capture `__tsplusTrace` on `assert` and `assertIO`, parse via `TraceElement.parse`, resolve mapped trace paths generically via `tsplus` config (`traceMap`) discovery and inversion (with no hardcoded library or directory-layout names) plus plain filesystem paths inside `IO`, display outer-to-inner assertion chains and explicit labels/expressions, and synthesize/filter a JS stack trace in `vitest.ts` pointing to the failing assertion location.
- Data-driven assertion rendering and extensibility: keep `Assertion` and `AssertionIO` purely data-driven via a structured `Render` AST, add type-id guards to test data types (`AssertionValue`, `AssertionFormatInput`, `FailureDetails`, `FailureDetailsResult`, `GenFailureDetails`, `Render`, `RenderParam`), pre-resolve source snippets in `IO`, route pure rendering through a `Showable` `Formatter` pipeline (`createTestFormatters(snippets?)`), ship built-in specialized formatters (equality `Expected` vs `Actual`, focused `labelAssertionFormatter` / `negationAssertionFormatter` / `booleanCombinatorFormatter`, recursive assertion chains, generic fallback, `GenFailureDetails`, unified `Render` and `RenderParam`), and expose `makeAssertionFormatter` plus extensible formatter registration/configuration so new assertions customize rendering without touching renderer internals.
- Runner consolidation: unify `vitest.ts` (`runTest` and `runTestIO`) onto `ConsoleRenderer.renderTestResult`, fix the `runTestIO` `Passed`/`Failed` bug, replace/back `LogLine` and `ExecutionResult` with `ShowDoc`, and simplify `ConsoleRenderer`, `DefaultTestReporter`, and `SummaryBuilder` to delegate to `ShowDoc` and `ShowConfig`.
- Test suite and Vitest project configuration in `packages/test` (`packages/test/vitest.config.ts`, `packages/test/test/renderer.test.ts`), plus `ShowDoc` tests in `packages/base/test/data/showable.test.ts`.

Out of scope:

- Structural or line-by-line diffing for `deepEqualTo`, `strictEqualTo`, or `equals` (deferred; pluggable later via the `Formatter` pipeline).
- Attaching `actual`/`expected` fields on the Vitest `Error` object (to avoid duplicate Vitest native diff output).
- Modifying the `tsplus` compiler submodule or adding compiler transforms beyond existing `__tsplusTrace` parameter injection.
- Deleting `AbstractRunnableSpec` or `DefaultRunnableSpec` (they remain compiling via the simplified `ConsoleRenderer` and `DefaultTestReporter`).

## Terms and users

- A **test author** writes tests using `assert`, `assertIO`, `Assertion.*`, and `@fncts/test/vitest`, and reads failure output in Vitest.
- A **library consumer** defines custom assertions and registers custom assertion formatters to produce readable domain-specific failure output without modifying renderer internals.
- A **package maintainer** maintains `Showable`, `packages/test` rendering modules, barrel files, circular-dependency cleanliness, and test suites.
- **`ShowDoc`** is the tagged interface-union AST in `packages/base/src/data/Showable/ShowDoc` representing structured formatted output.
- **`Formatter`** is the pluggable `Showable` interface (`{ name, format }`) evaluated sequentially by `formatValue`.
- **`AssertionValue`** is the runtime record linking an `AssertionIO`, the actual value, its evaluation `result`, optional `expression`, and optional `sourceLocation`.
- **`TraceElement`** is the parsed representation (`SourceLocation | NoLocation`) of a `__tsplusTrace` string.
- **`TestResult`** is `FreeBooleanAlgebra<FailureDetailsResult>`, representing the combined outcome of evaluating one or more assertions.

## Compatibility

- Changes to `@fncts/base` (`ShowDoc.indent` and diagnostic `ShowGroup` entries) are additive at runtime, with two source-compatibility exceptions: any exhaustive caller of `ShowDoc.match` must add the `Indent` handler, and because `ShowStyle` is `Record<ShowGroup, (s: string) => string>`, any consumer constructing a complete 12-entry `ShowStyle` object literal must add the seven new diagnostic keys (or spread `defaultShowStyle`). Callers passing `ShowOptions.styles` as `Partial<ShowStyle>` remain source-compatible.
- Test-author APIs in `@fncts/test` (`assert`, `assertIO`, `Assertion.*`, `it`, `test`, `suite`, `describe`, `calledTimes`) remain source-compatible for existing test suites across the repository.
- Internal rendering types and APIs in `@fncts/test` (`LogLine`, `Fragment`, `Line`, `Message`, `Style`, `ExecutionResult.lines`, and `ConsoleRenderer` signatures) may change as part of this refactor. No other package in the monorepo imports `LogLine` or `ConsoleRenderer` directly.

## R1. `ShowDoc.indent` and diagnostic `ShowGroup` extensions

As a package maintainer, I want `ShowDoc` to support delimiter-free indentation and diagnostic style groups so that `packages/test` can compose and render test failures directly with `ShowDoc` without maintaining a parallel AST.

### Acceptance criteria

1. WHEN `ShowDoc` is defined in `packages/base/src/data/Showable/ShowDoc/definition.ts`, THEN the module SHALL export `ShowDocTag.Indent = "Indent"`, a named `Indent` interface (`{ readonly _tag: ShowDocTag.Indent; readonly spaces: number; readonly doc: ShowDoc }`), include `Indent` in `ShowDoc`, and export fluent type guard `isIndent(self: ShowDoc): self is Indent` annotated `@@ fluent fncts.ShowDoc isIndent`.
2. WHEN a caller invokes `ShowDoc.indent(doc, spaces = 2)` in `packages/base/src/data/Showable/ShowDoc/constructors.ts`, THEN the system SHALL return `{ _tag: ShowDocTag.Indent, spaces, doc }`, annotated `@@ static fncts.ShowDocOps indent`.
3. WHEN `ShowDoc.render(config)` renders an `Indent` node in `packages/base/src/data/Showable/render.ts`, THEN the system SHALL render the child `doc` with indentation `indent + doc.spaces` without adding opening or closing delimiters, aligning multiline `Lines` and `Block` children cleanly.
4. WHEN a caller reads `doc.dim` or invokes `doc.match(cases)` in `packages/base/src/data/Showable/ShowDoc/api.ts`, THEN `dim` SHALL preserve `spaces` and recursively dim `doc`, and `match` SHALL require and invoke the `Indent` handler for `Indent` nodes.
5. WHEN `ShowGroup` and `defaultShowStyle` are defined in `packages/base/src/data/Showable/styles.ts`, THEN `ShowGroup` SHALL include `"error" | "success" | "warning" | "info" | "primary" | "bold" | "underline"` mapped respectively to `Ansi.red`, `Ansi.green`, `Ansi.yellow`, `Ansi.cyan`, `Ansi.blue`, `Ansi.bold`, and `Ansi.underline`.
6. WHEN existing `Showable` callers pass `ShowOptions.styles` as `Partial<ShowStyle>` or call `show` / `createShow` on existing values, THEN existing behavior and types SHALL remain compatible (while complete `ShowStyle` literals must supply the seven new `ShowGroup` keys or spread `defaultShowStyle`).

## R2. Call-site traceability via `__tsplusTrace` and `TraceElement`

As a test author, I want every failed `assert` or `assertIO` call to capture its call-site location and preserve assertion labels/expressions so that failure output traces directly back to the original test code.

### Acceptance criteria

1. WHEN `assert` or `assertIO` is called in `packages/test/src/api.ts`, THEN both functions SHALL accept an optional `__tsplusTrace?: string` parameter populated by the `tsplus` compiler.
2. WHEN `traverseResult` constructs the root `AssertionValue`, THEN the system SHALL parse `__tsplusTrace` with `TraceElement.parse` and store the resulting location in `AssertionValue.sourceLocation` (or `Nothing()` when absent or `NoLocation`). Because `traverseResultLoop` prepends inner assertions using `Cons`, `failureDetails.assertion` is stored inner-to-outer (`head` is innermost, `last` is the outermost root assertion owning `sourceLocation`).
3. WHEN an assertion carries an explicit label (via `Assertion.label` or `AssertionIO.label`) or `AssertionValue.expression`, THEN the system SHALL preserve that context through `traverseResult` and display it in rendered failure output.
4. WHEN `assert` is invoked in either pipeable form (`value.assert(assertion)`) or curried form (`assert(assertion)(value)`), THEN `sourceLocation` SHALL capture the trace passed at the assertion call site.

## R3. Source-snippet resolution and rendering

As a test author, I want failure output to display the offending source lines from disk with line numbers and a column pointer so that I can see the failing expression immediately without switching files.

### Acceptance criteria

1. WHEN `SourceSnippet` receives a `TraceElement` with `_tag === "SourceLocation"`, THEN the system SHALL NOT rely on hardcoded library- or layout-specific names (`@fncts`, `packages`); instead it SHALL resolve mapped trace paths generically by discovering `traceMap` from `tsplus` config (`tsplus.config.json` or `tsconfig.{test,build,}.json` via `compilerOptions.tsPlusConfig`, `extends`, and one-hop `references`) or accepting an explicit `traceMap` option, inverting matching `traceMap` rules generically, and resolving plain absolute or relative filesystem paths.
2. WHEN the resolved source file exists and is readable, THEN the system SHALL produce a `ShowDoc` containing the failing line plus up to 2 lines of context above and below, with line numbers styled `"dim"`, the failing line prefixed with a `>` marker styled `"error"`, and a caret (`^`) indicator aligned under `columnNumber` when `columnNumber` is positive and within the line bounds.
3. IF the trace is `NoLocation`, the file does not exist, line number is out of range, or reading fails, THEN the system SHALL omit the snippet without throwing and SHALL still display the `file:line:col` location header when a `SourceLocation` is present.
4. WHEN `SourceSnippet` reads files or `process.cwd()`, THEN all file reads (`FileReader = (filePath: string) => UIO<Maybe<string>>`, with `defaultFileReader` using `node:fs/promises` via `IO.fromPromise`) and `process.cwd()` lookups SHALL execute inside `IO`, config discovery SHALL compose built-in `IO` combinators (`IO.firstSuccess`, `.orElse`, `IO.fromMaybeNow`, `.maybe`), and non-Node runtimes where `process` or `node:fs/promises` is unavailable SHALL return `Nothing()` cleanly and fall back to location-only output without crashing on module load or invocation.

## R4. Data-driven assertion model and `Showable` `Formatter` pipeline

As a package maintainer, I want assertions to stay purely data-driven and render through `Showable`'s `Formatter` pipeline so that values, assertions, and diagnostics share one layout engine and `ShowConfig`.

### Acceptance criteria

1. WHEN defining or constructing `Assertion` and `AssertionIO`, THEN they SHALL remain purely data-driven via the structured `Render` AST (`RenderFunction` and `RenderInfix`) without embedding rendering logic inside assertion constructors.
2. WHEN test data types (`AssertionValue`, `AssertionFormatInput`, `FailureDetails`, `FailureDetailsResult`, `GenFailureDetails`, `Render`, `RenderParam`) are inspected by `Showable` formatters, THEN each SHALL carry a `Symbol.for(...)` type-id property and matching type guard so formatters match reliably without duck-typing collisions.
3. WHEN `ConsoleRenderer` formats a `TestResult` or assertion failure, THEN it SHALL pre-resolve source snippets in `IO` via `resolveSourceSnippets` before entering pure rendering, pass the resolved `ReadonlyMap<string, ShowDoc>` into pure `createTestFormatters(snippets?)`, and pass `[...customFormatters, ...registeredFormatters, ...testFormatters]` via `ShowOptions.formatters` into `Showable`'s single-pass `formatValue` + `ShowDoc.render(config)` pipeline, letting `Showable`'s `resolveShowConfig` append `defaultFormatters` once. `TestRendererConfig` SHALL omit `overrideFormatters` so callers cannot silently bypass assertion rendering.
4. WHEN `ShowConfig` options (`colors`, `breakLength`, `depth`, `compact`, `maxArrayLength`, `styles`, `stylize`) are supplied to the renderer, THEN nested actual values, expected values, and assertion parameters SHALL all inherit and obey those options in one render pass.
5. WHEN `failureDetailsFormatter` or `recursiveAssertionFormatter` invokes an assertion formatter, THEN it SHALL wrap the current `AssertionValue` and its `AssertionFormatterContext` (`isNegated`, `chain`, `renderSourceSnippet`) in an `AssertionFormatInput` passed to `formatValue`, avoiding global mutable state.

## R5. Built-in assertion formatters

As a test author, I want common assertion shapes and property-test failures rendered clearly so that I can diagnose failures at a glance.

### Acceptance criteria

1. WHEN an `AssertionValue` has a `RenderFunction` named `"deepEqualTo"`, `"strictEqualTo"`, or `"equals"`, THEN the equality formatter SHALL render labeled `Expected:` and `Actual:` indented `ShowDoc` blocks using `formatValue` for both values (and negated phrasing such as `Expected not:` when inverted).
2. WHEN an `AssertionValue` represents labels (`:`), negation (`not`), or boolean combinators (`&&`, `||`), THEN the focused, linear formatters (`labelAssertionFormatter`, `negationAssertionFormatter`, `booleanCombinatorFormatter`) SHALL render the label/combinator structure clearly without redundant nested parentheses (sharing unified `formatRender` / `formatRenderParam` helpers) AND SHALL peel and preserve all intervening wrappers (`:` labels and `not(...)` negation) from the structured `Render` tree before advancing to the next evaluated `AssertionValue` in `ctx.chain`, even when the evaluated chain has multiple elements. The formatters SHALL track effective negation without double-negating when an inner `AssertionValue`'s `result.value.isSuccess` already reflects an enclosing `not(...)`, and SHALL delegate evaluated child assertions through `formatValue(new AssertionFormatInput(child, childCtx))`. Labeled equality (such as `deepEqualTo(2).label("expected count")` on `1`) SHALL render both the label and the `Expected:` / `Actual:` blocks; negated equality (such as `not(deepEqualTo(2))` on `2`) and composed negated-and-labeled assertions (both `not(deepEqualTo(2)).label("count")` and `not(deepEqualTo(2).label("count"))` on `2`) SHALL render the label, `Expected not:`, and `Actual:`.
3. WHEN an `AssertionValue` chain originates from `Assertion.rec` (such as `isJust`, `isLeft`, `isRight`, `succeeds`, `fails`, `halts`, `some`, `every`, or `hasSize`), THEN `failureDetailsFormatter` SHALL reverse `failureDetails.assertion` once from inner-to-outer into outer-to-inner order before formatting, extract `sourceLocation` from the outermost root assertion (or first `Just` in outer-to-inner order), and render the outer-to-inner assertion chain with the failing sub-assertion highlighted.
4. WHEN an `AssertionValue` does not match any specialized formatter, THEN the generic fallback formatter SHALL render `<actual> did not satisfy <render>` (or `satisfied` when inverted) using `formatValue` for both the actual value and the structured `Render` AST.
5. WHEN a `FailureDetailsResult` contains `GenFailureDetails`, THEN the `GenFailureDetails` formatter SHALL convert the zero-based `details.iterations` field to a 1-based count (`details.iterations + 1`) with singular/plural wording (`1 iteration` for `0`, `2 iterations` for `1`), render the shrunken input via `formatValue`, and also render the original input before shrinking when it differs from the shrunken input.
6. WHEN a `FailureDetails` carries a `sourceLocation` (or `AssertionValue.sourceLocation`), THEN the failure formatter SHALL render the `file:line:col` location header and any available `SourceSnippet` alongside the failure details.

## R6. Extensible custom assertion rendering

As a library consumer, I want to add custom rendering for new assertions without modifying renderer internals so that domain-specific assertions can produce clear failure output.

### Acceptance criteria

1. WHEN a consumer wants custom rendering for an assertion, THEN `packages/test` SHALL export `makeAssertionFormatter(nameOrPredicate, format)` returning a standard `Showable` `Formatter` that matches `AssertionFormatInput` (receiving `{ value, context }`), and falls back to matching a bare `AssertionValue` with a default empty context.
2. WHEN a consumer provides custom formatters through `TestRendererConfig.formatters` or registers one via a renderer registry helper (such as `registerAssertionFormatter`), THEN custom formatters SHALL take precedence over built-in `createTestFormatters` formatters and `Showable`'s `defaultFormatters`. `TestRendererConfig` SHALL omit `overrideFormatters` so callers cannot accidentally disable assertion rendering.
3. WHEN a new assertion (such as `Assertion.make("matchesRegex", ...)`) is paired with a custom `AssertionFormatter`, THEN the renderer SHALL output the custom `ShowDoc` without requiring any edits to `ConsoleRenderer` or built-in formatters.

## R7. `LogLine`, `ConsoleRenderer`, `DefaultTestReporter`, `SummaryBuilder`, and `vitest.ts` consolidation

As a package maintainer and test author, I want `LogLine`, `ConsoleRenderer`, `DefaultTestReporter`, `SummaryBuilder`, and `vitest.ts` unified onto `ShowDoc` with consistent error reporting and clean stack traces.

### Acceptance criteria

1. WHEN `LogLine` (`Fragment`, `Line`, `Message`, `Style`) and `ExecutionResult` are refactored, THEN `ExecutionResult` and `LogLine` helpers SHALL be backed by `ShowDoc` instead of maintaining a separate ANSI-formatting pipeline (eliminating the `Style.Ansi` ignored-color and `Line.optimized` dropped-style defects).
2. WHEN `ConsoleRenderer` renders `ExecutionResult`, `TestResult`, or single failures, THEN `detectColors`, `resolveTestShowConfig`, `ConsoleRenderer.renderTestResult`, `ConsoleRenderer.render`, `ConsoleRenderer.renderSingle`, and `TestRenderer` SHALL return `UIO<...>` so all environment and file IO runs inside `IO`, while delegating all ANSI styling and layout to `ShowDoc.render(showConfig)` with `colors` configurable via `ShowOptions` (defaulting to enabled when `process` is defined and running in a TTY or Vitest unless `NO_COLOR` is set, and defaulting to `false` when `process` is unavailable).
3. WHEN `DefaultTestReporter` and `SummaryBuilder` render suite/test outcomes, causes, and stats, THEN `DefaultTestReporter.render` and `SummaryBuilder.buildSummary` SHALL return `UIO<...>` and delegate assertion and failure rendering to the `ShowDoc`-based `ConsoleRenderer` pipeline (with `DefaultTestReporter.report` and `AbstractRunnableSpec.run` binding the effects) so `AbstractRunnableSpec` and `DefaultRunnableSpec` continue to compile and work.
4. WHEN a test fails inside `packages/test/src/vitest.ts` (in either `runTest` or `runTestIO`), THEN both paths SHALL call a single unified `createTestFailureError` (`UIO<Error>`) built on `ConsoleRenderer.renderTestResult` (handling `And`, `Or`, `Not`, `FailureDetails`, and `GenFailureDetails`) and `runTestIO` SHALL report the failure status as `Failed` instead of `Passed`.
5. WHEN `vitest.ts` fails a test with an `Error`, THEN `createTestFailureError` SHALL pre-resolve the failing assertion's captured `SourceLocation` via `resolveTracePath` inside `IO`, `error.message` SHALL contain the complete `ShowDoc`-rendered failure output, `actual` and `expected` SHALL NOT be attached to the `Error`, and pure `formatErrorStack(originalStack, location, resolvedPath?)` SHALL prepend a synthesized stack frame (`    at <resolvedPath>:<lineNumber>:<columnNumber>`) when a `SourceLocation` is available while filtering out internal `@fncts/test` frames across both source and packed paths (`packages/test/(src|dist)/(?:_(?:mjs|cjs)/)?(vitest|api)\.(ts|mjs|cjs)` and `@fncts/test/(vitest|api)`). `runTestIO` SHALL compose the error with `IO.haltNow`, and `runTest` SHALL return `createTestFailureError(result).flatMap(IO.haltNow).unsafeRunPromise()` on failure.
6. IF no captured `SourceLocation` is available AND `error.stack` filtering would remove every stack frame, THEN the system SHALL keep the original unfiltered stack rather than leaving `error.stack` empty or undefined.

## R8. Verification, barrel files, circular dependencies, and test coverage

As a package maintainer, I want complete unit tests, clean barrel exports, zero circular dependencies, and green repository checks so that the refactor is proven safe before merge.

### Acceptance criteria

1. WHEN `packages/base/test/data/showable.test.ts` runs, THEN tests SHALL cover `ShowDoc.indent` (single-line, multiline `Lines` and `Block`, custom `spaces`), `isIndent`, `dim` on `Indent`, `match` on `Indent`, and all seven new diagnostic `ShowGroup` styles.
2. WHEN `packages/test/vitest.config.ts` is added and `CI=1 pnpm --filter @fncts/test test run` runs, THEN `packages/test/test/renderer.test.ts` SHALL execute and cover:
   - Call-site traceability (`file:line:col`) and `SourceSnippet` rendering (automatic `tsplus.config.json` discovery from package `cwd` and repo root, arbitrary non-`@fncts` / non-`packages` `traceMap` rules, custom `traceMap` with `IO`-based injectable `readFile`, plain path trace, missing file fallback, out-of-range line/column fallback).
   - Nested assertion chain and labels:
     - `isJust(deepEqualTo(2))` failing on `Just(1)`: assert exact outer-before-inner output order (outer `isJust(...)` before inner equality failure with `Expected: 2` and `Actual: 1`).
     - `isJust(deepEqualTo(2))` failing on `Nothing()`: because `Assertion.rec` takes its `orElse` branch and the inner equality assertion never runs, assert the outer failure shows `Nothing()` without fabricating an inner `Expected:` / `Actual:` equality block.
     - Labeled equality `deepEqualTo(2).label("expected count")` failing on `1`: assert the output includes both `"expected count"` and the `Expected:` / `Actual:` blocks.
     - Negated equality `not(deepEqualTo(2))` (or `deepNotEqualTo(2)`) failing on `2`: assert the output includes `Expected not:` and `Actual:`.
     - Composed negation and label `not(deepEqualTo(2)).label("count")` failing on `2`: assert the output includes `"count"`, `Expected not:`, and `Actual:`.
     - Composed negation and label `not(deepEqualTo(2).label("count"))` failing on `2`: assert the output includes `"count"`, `Expected not:`, and `Actual:`.
   - Built-in formatters (`deepEqualTo`, `strictEqualTo`, `equals`, `not`, `&&`, `||`, `isJust`, `every`, and `GenFailureDetails` with `iterations: 0` asserting `"1 iteration"` and `iterations: 1` asserting `"2 iterations"`, both with and without shrinking).
   - Non-Node runtime safety: stub `globalThis.process = undefined` (restoring in `finally`) and assert `SourceSnippet` and `ConsoleRenderer.renderTestResult` succeed without throwing, default to `colors: false`, and produce location-only output.
   - `ShowConfig` propagation (`colors: false` vs `colors: true`, `breakLength`, `depth`).
   - Custom assertion extensibility via `makeAssertionFormatter` (including verifying access to `AssertionFormatterContext`) without modifying renderer internals.
   - `vitest.ts` error message and synthesized/filtered `error.stack` behavior (asserting `runTest` and `runTestIO` reject with the rendered `Error` omitting `actual`/`expected`, `formatErrorStack` drops both source and packed `@fncts/test` frames and prepends the synthesized `SourceLocation` frame, and preserves the original stack when no location is present and filtering removes all frames).
   - Standalone reporter integration test using an `ExecutedSpec` with one passing, one failing, and one ignored test (with annotations), running `DefaultTestReporter.render`, `ConsoleRenderer.render`, and `SummaryBuilder.buildSummary`, asserting rendered statuses, annotations, and summary counts (`1` passed, `1` failed, `1` ignored).
3. WHEN barrel files (`packages/test/src/data.ts`, `packages/test/src/control.ts`, `packages/test/src/data/LogLine.ts`) are updated, THEN they SHALL match repository `codegen` barrel conventions via `eslint --fix`.
4. WHEN repository validation runs after implementation, THEN `pnpm build`, `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`, `CI=1 pnpm --filter @fncts/test test run`, `CI=1 pnpm --filter @fncts/schema test run`, `pnpm --filter @fncts/base --filter @fncts/test lint`, and `pnpm --filter @fncts/test circular` SHALL all succeed.
