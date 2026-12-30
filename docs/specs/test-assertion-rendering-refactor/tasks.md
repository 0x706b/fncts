# Tasks: Test assertion rendering, LogLine, and ConsoleRenderer refactor

Status: Approved design. Ready for implementation.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Extend `ShowDoc` and `ShowGroup` in `packages/base`

- [x] 1.1 Add `ShowDocTag.Indent`, `Indent` interface, and `isIndent` guard in `packages/base/src/data/Showable/ShowDoc/definition.ts`
  - Add `Indent = "Indent"` to `ShowDocTag`.
  - Add `export interface Indent { readonly _tag: ShowDocTag.Indent; readonly spaces: number; readonly doc: ShowDoc }`.
  - Add `Indent` to `export type ShowDoc`.
  - Export `isIndent(self: ShowDoc): self is Indent` with `@@ fluent fncts.ShowDoc isIndent`.
  - _Requirements: R1.1_

- [x] 1.2 Add `ShowDoc.indent` constructor in `packages/base/src/data/Showable/ShowDoc/constructors.ts`
  - Export `indent(doc: ShowDoc, spaces = 2): ShowDoc` with `@@ static fncts.ShowDocOps indent`.
  - _Requirements: R1.2_

- [x] 1.3 Handle `Indent` in `packages/base/src/data/Showable/ShowDoc/api.ts` and `packages/base/src/data/Showable/render.ts`
  - Update `dim` to recurse into `Indent.doc` while preserving `spaces`.
  - Add required `Indent` case to `match`.
  - Render `ShowDocTag.Indent` in `renderDoc` with `indent + doc.spaces` and no delimiters.
  - _Requirements: R1.3, R1.4_

- [x] 1.4 Extend `ShowGroup` and `defaultShowStyle` in `packages/base/src/data/Showable/styles.ts`
  - Add `"error" | "success" | "warning" | "info" | "primary" | "bold" | "underline"` mapped to `Ansi.red`, `Ansi.green`, `Ansi.yellow`, `Ansi.cyan`, `Ansi.blue`, `Ansi.bold`, and `Ansi.underline`.
  - _Requirements: R1.5, R1.6_

- [x] 1.5 Add unit tests for `ShowDoc.indent`, `isIndent`, `dim`, `match`, and new `ShowGroup` styles in `packages/base/test/data/showable.test.ts`
  - Cover default/custom spaces, multiline `Lines` and `Block` children, `dim`, `match`, and all seven new style groups.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R8.1_

## 2. Add type-id guards and `__tsplusTrace` traceability in `packages/test`

- [x] 2.1 Add type-id symbols and guards to test data types
  - `packages/test/src/data/AssertionValue/definition.ts`: add `isAssertionValue`; change `sourceLocation` to `Maybe<TraceElement>`.
  - `packages/test/src/data/AssertionValue/api.ts`: update `withContext` signature for `Maybe<TraceElement>`.
  - `packages/test/src/data/FailureDetails.ts`: add `FailureDetailsTypeId` and `isFailureDetails`.
  - `packages/test/src/data/AssertionResult.ts`: add `FailureDetailsResultTypeId` and `isFailureDetailsResult`.
  - `packages/test/src/data/GenFailureDetails.ts`: add `GenFailureDetailsTypeId` and `isGenFailureDetails`.
  - `packages/test/src/data/Render/definition.ts`: add `RenderTypeId` and `isRender`.
  - `packages/test/src/data/RenderParam/definition.ts`: add `RenderParamTypeId` and `isRenderParam`.
  - _Requirements: R2.2, R4.1, R4.2_

- [x] 2.2 Wire `__tsplusTrace` into `assert`, `assertIO`, and `traverseResult` in `packages/test/src/api.ts`
  - Add `__tsplusTrace?: string` to `assert` and `assertIO`.
  - Parse via `TraceElement.parse(__tsplusTrace)` and pass into `traverseResult` to populate the root `AssertionValue.sourceLocation`.
  - Preserve `expression` and `sourceLocation` through `traverseResultLoop`.
  - Verify both pipeable (`value.assert(assertion)`) and curried (`assert(assertion)(value)`) calls capture traces under `tsconfig.test.json`.
  - Document and preserve the inner-to-outer `failureDetails.assertion` invariant produced by `traverseResultLoop` (`head` = innermost, `last` = outermost root owning `sourceLocation`).
  - _Requirements: R2.1, R2.2, R2.3, R2.4_

## 3. Implement `SourceSnippet.ts` and `formatters.ts`

- [x] 3.1 Create `packages/test/src/control/TestRenderer/SourceSnippet.ts`
  - Remove hardcoded `@fncts` / `packages` names and `node:path` dependency; discover and invert `tsplus` `traceMap` rules generically (`tsplus.config.json` and `tsconfig.{test,build,}.json` via `compilerOptions.tsPlusConfig`, `extends`, and one-hop `references`, plus explicit `traceMap` option) and resolve plain absolute/relative paths.
  - Perform all file reads (`FileReader = (filePath: string) => UIO<Maybe<string>>`, `defaultFileReader` using `node:fs/promises` via `IO.fromPromise`) and `process.cwd()` reads inside `IO`, composing config discovery with built-in `IO` combinators (`IO.firstSuccess`, `.orElse`, `IO.fromMaybeNow`, `.maybe`).
  - Export `resolveSourceSnippets` to pre-resolve deduplicated `SourceLocation`s into a `ReadonlyMap<string, ShowDoc>` before pure formatting.
  - Render `file:line:col` header plus ±2 context lines, `dim` line numbers, `error` `>` marker, and `error` `^` caret when `columnNumber` is valid; gracefully fall back to location-only output on missing files, `NoLocation`, non-Node environments, or out-of-range line/column numbers.
  - _Requirements: R3.1, R3.2, R3.3, R3.4_

- [x] 3.2 Create `packages/test/src/control/TestRenderer/formatters.ts`
  - Keep strictly pure (zero IO, zero `SourceSnippet` import), linear, functional, and data-driven with small pure helpers and unified `formatRender` / `formatRenderParam` (no nested ternaries or nested loops).
  - Define `AssertionFormatInput` (`AssertionFormatInputTypeId`, `isAssertionFormatInput`) wrapping `{ value: AssertionValue<A>, context: AssertionFormatterContext }`.
  - Implement `makeAssertionFormatter` (matching `AssertionFormatInput`, with fallback for bare `AssertionValue`), `registerAssertionFormatter`, `unregisterAssertionFormatter`, and `getRegisteredAssertionFormatters`.
  - Hoist stateless formatters to module top-level constants and implement `createTestFormatters(snippets?: ReadonlyMap<string, ShowDoc>)` containing: `failureDetailsResultFormatter`, `genFailureDetailsFormatter` (1-based `iterations + 1` with singular/plural wording), `makeFailureDetailsFormatter` (reversing `failureDetails.assertion` once into outer-to-inner order and looking up pre-resolved snippets), `equalityAssertionFormatter` (`deepEqualTo`, `strictEqualTo`, `equals`), focused `labelAssertionFormatter` (`:`), `negationAssertionFormatter` (`not`), and `booleanCombinatorFormatter` (`&&`, `||`) (peeling intervening `:` and `not(...)` wrappers from the structured `Render` tree before advancing `ctx.chain` only when `inner` matches `ctx.chain.tail.head`, tracking effective negation without double-negation, and delegating through `AssertionFormatInput`), `recursiveAssertionFormatter` (wrapping inner steps in `AssertionFormatInput`), `genericAssertionFormatter`, `renderFormatter`, and `renderParamFormatter`.
  - Ensure `packages/test/src/data/*` modules do not import from `packages/test/src/control/TestRenderer/*` (leaving existing `data/RenderParam/api.ts` -> `control/AssertionIO/definition.ts` untouched).
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R6.1, R6.2, R6.3_

## 4. Consolidate `LogLine`, `ExecutionResult`, `ConsoleRenderer`, `DefaultTestReporter`, and `SummaryBuilder`

- [x] 4.1 Refactor `packages/test/src/data/LogLine/` and `packages/test/src/data/ExecutionResult.ts` onto `ShowDoc`
  - Replace/back `LogLine` helpers (`info`, `error`, `warn`, `primary`, `detail`, `fr`, `dim`, `bold`, `underlined`, `sp`) with `ShowDoc` nodes using the new `ShowGroup` values.
  - Remove broken `Style.Ansi` and `Line.optimized` code.
  - Update `ExecutionResult` to store `ShowDoc` and preserve `and`, `or`, `invert`, and `withAnnotations`.
  - _Requirements: R7.1_

- [x] 4.2 Refactor `packages/test/src/control/TestRenderer/ConsoleRenderer.ts`
  - Define `TestRendererConfig` as `Omit<Partial<ShowOptions>, "overrideFormatters"> & { readonly showSourceSnippet?: boolean; readonly snippet?: SourceSnippetOptions }`.
  - Update `TestRenderer`, `detectColors`, `resolveTestShowConfig`, `ConsoleRenderer.renderTestResult`, `ConsoleRenderer.render`, and `ConsoleRenderer.renderSingle` to return `UIO<...>`.
  - Pre-resolve snippets in `IO` via `resolveSourceSnippets` before calling pure `createTestFormatters(snippets)`, passing `[...custom, ...registered, ...createTestFormatters(snippets)]` into `ShowOptions.formatters` so `Showable`'s `resolveShowConfig` appends `defaultFormatters` once (and defensively ignoring any runtime `overrideFormatters`).
  - _Requirements: R4.3, R4.4, R6.2, R7.2_

- [x] 4.3 Update `packages/test/src/control/DefaultTestReporter/render.ts`, `packages/test/src/control/SummaryBuilder.ts`, and `packages/test/src/control/AbstractRunnableSpec.ts`
  - Return `UIO<...>` from `DefaultTestReporter.render` and `SummaryBuilder.buildSummary` (bound in `DefaultTestReporter.report` and `AbstractRunnableSpec.run`), delegating assertion, `GenFailureDetails`, and cause rendering to `ShowDoc` and the new `ConsoleRenderer` / `createTestFormatters` pipeline.
  - Confirm `AbstractRunnableSpec` and `DefaultRunnableSpec` compile without changes to public test-author APIs.
  - _Requirements: R7.3_

## 5. Refactor `packages/test/src/vitest.ts`

- [x] 5.1 Unify `runTest` and `runTestIO` onto `ConsoleRenderer.renderTestResult`
  - Introduce `createTestFailureError(result: TestResult): UIO<Error>` calling `ConsoleRenderer.renderTestResult` and `resolveTracePath` inside `IO` (returning `IO.haltNow(error)` in `runTestIO` and `.flatMap(IO.haltNow).unsafeRunPromise()` on failure in `runTest`).
  - Fix the `runTestIO` bug that passed `Passed` instead of `Failed`.
  - Do not attach `actual` or `expected` to the thrown `Error`.
  - Keep `formatErrorStack(originalStack, location, resolvedPath?)` pure, prepending `    at <resolvedPath>:<lineNumber>:<columnNumber>` when a `SourceLocation` is available and filtering internal frames across both source and packed module paths (`packages/test/(src|dist)/(?:_(?:mjs|cjs)/)?(vitest|api)\.(ts|mjs|cjs)` and `@fncts/test/(vitest|api)`), keeping the original stack if no `SourceLocation` is available and filtering would remove every frame.
  - _Requirements: R7.4, R7.5, R7.6_

## 6. Tests, barrels, and repository validation

- [x] 6.1 Create `packages/test/vitest.config.ts` and `packages/test/test/renderer.test.ts`
  - Configure Vitest project matching other packages in `packages/*/vitest.config.ts`.
  - Add tests covering traceability & `SourceSnippet` (automatic `tsplus.config.json` discovery from package `cwd` and repo root, arbitrary non-`@fncts`/non-`packages` `traceMap` rules, custom `traceMap` with `IO`-based injectable `readFile`, plain path, missing file, out-of-range line/column), nested chains with separate expectations (`isJust(deepEqualTo(2))` on `Just(1)` checking exact outer-before-inner order and `Expected: 2`/`Actual: 1`, and on `Nothing()` checking `Nothing()` without fabricated inner equality blocks), labeled equality (`deepEqualTo(2).label("expected count")` asserting both label and `Expected:`/`Actual:`), negated equality (`not(deepEqualTo(2))` asserting `Expected not:` and `Actual:`), composed negation and label regressions (`not(deepEqualTo(2)).label("count")` and `not(deepEqualTo(2).label("count"))` failing on `2`, both asserting `"count"`, `Expected not:`, and `Actual:`), all built-in formatters (including `GenFailureDetails` with `iterations: 0` -> `"1 iteration"` and `iterations: 1` -> `"2 iterations"`), non-Node runtime safety (stubbing `globalThis.process = undefined` and verifying `colors: false` and location-only output without throwing), `ShowConfig` propagation (`colors`, `breakLength`, `depth`), custom `makeAssertionFormatter` extensibility (including `AssertionFormatterContext`), `vitest.ts` error/stack synthesis & source/packed frame filtering (`formatErrorStack`, `runTest`, and `runTestIO`), and a standalone reporter integration test (passing, failing, and ignored tests with annotations checking statuses, annotations, and summary counts).
  - _Requirements: R8.2_

- [x] 6.2 Regenerate barrel files and run full validation
  - Run `eslint --fix` on barrel files (`packages/test/src/data.ts`, `packages/test/src/control.ts`, `packages/test/src/data/LogLine.ts`) and verify `codegen` comments remain accurate.
  - Run in order:
    - `pnpm build`
    - `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`
    - `CI=1 pnpm --filter @fncts/test test run`
    - `CI=1 pnpm --filter @fncts/schema test run`
    - `pnpm --filter @fncts/base --filter @fncts/test lint`
    - `pnpm --filter @fncts/test circular`
  - _Requirements: R8.3, R8.4_
