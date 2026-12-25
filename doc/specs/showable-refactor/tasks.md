# Tasks: Showable refactor

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Core types, `ShowDoc`, and `Pure` context

- [x] 1.1 Create `packages/base/src/data/Showable/doc.ts`
  - Define the `ShowDoc` tagged union (`Text`, `Styled`, `Concat`, `Lines`, `Block` with optional `groupable` and `hasTrailer`).
  - Export constructors `ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.concat`, `ShowDoc.lines`, `ShowDoc.block`, and `ShowDoc.empty`.
  - _Requirements: R5.1, R6.1, R6.4_

- [x] 1.2 Create `packages/base/src/data/Showable/context.ts`
  - Define `ShowOptions`, `ShowConfig`, `ShowConfigTag = Tag<ShowConfig>()`, `ShowState`, `ShowComputationZ<A>`, `ShowComputation`, and `initialShowState`.
  - Implement `resolveShowConfig(options?)` with defaults (`maxArrayLength: 100`, `maxStringLength: 100`, `breakLength: 100`, `compact: 3`, `colors: false`, `depth: 3`, `showHidden: true`, `indentationLevel: 0`, `groupElements: true`), `styles` merging over `defaultShowStyle`, `stylize` resolution, and `formatters` / `overrideFormatters` precedence.
  - Export `Pure` helpers `getConfig`, `withConfig`, and `getState`.
  - _Requirements: R1.1, R1.2, R1.3, R2.1, R2.2, R4.1, R4.2, R4.3, R6.1_

- [x] 1.3 Update `packages/base/src/data/Showable/definition.ts`
  - Change `Showable` to `[showableSymbol](): ShowComputation`.
  - Implement descriptor-based `getShowableMethod(value)` walking the prototype chain with `Object.getOwnPropertyDescriptor` and accepting only function-valued data properties.
  - Update `isShowable` to delegate to `getShowableMethod` without executing any getters.
  - _Requirements: R3.1, R3.2, R7.5_

## 2. Layout renderer and column grouping

- [x] 2.1 Create `packages/base/src/data/Showable/render.ts`
  - Implement stateless `render(doc, config)` handling `Text`, `Styled`, `Concat`, `Lines`, and `Block`.
  - Always call `getStringWidth(str, true)` when measuring rendered text width for `breakLength` and column padding, regardless of `config.colors`.
  - Evaluate single-line layout first: when `Number(config.compact) >= 1`, the full block (including any trailer) fits within `config.breakLength`, and neither prefix nor entries contain `\n`, output on a single line.
  - Otherwise output a multiline block indented by two spaces per nesting level starting from `config.indentationLevel`.
  - Apply `config.stylize` to `Styled` nodes.
  - _Requirements: R5.2, R5.3, R5.4, R5.5, R5.6, R6.2, R7.11_

- [x] 2.2 Implement `groupColumns` in `packages/base/src/data/Showable/render.ts`
  - Trigger only in multiline mode (after single-line layout does not apply) when `config.groupElements` is `true`, `Number(config.compact) >= 1`, `block.groupable` is `true`, and body entries (excluding any trailer) exceed `6`.
  - Compute column count from available width and widest entry, capped at `Math.min(Number(config.compact) * 4, 15)`.
  - Determine right-alignment by inspecting body `ShowDoc` nodes (`Styled` with group `"number"` or `"bigint"`), without touching source JS values.
  - Keep the final entry on its own last line when `block.hasTrailer` is `true` in multiline mode.
  - _Requirements: R6.1, R6.2, R6.3, R6.4, R6.5, R6.6, R7.5_

## 3. Formatter engine and composable helpers

- [x] 3.1 Create `packages/base/src/data/Showable/formatter.ts`
  - Define `Formatter`, `makeFormatter<A>(name, guard, format)`, and `FormattedEntries` (`{ readonly entries: ReadonlyArray<ShowDoc>; readonly hasTrailer?: boolean }`).
  - Implement `formatValue(value)` with first-match dispatch, immutable `===`-based `seen` and `circular` tracking, `<ref *N> ` prefixing, `[Circular *N]` back-edges, and safe fallback when `overrideFormatters` matches nothing.
  - Implement `formatBlock` accepting `entries: Lazy<ShowComputationZ<ReadonlyArray<ShowDoc> | FormattedEntries>>`, checking `state.depth > config.depth` lazily (returning `[summary]` styled as `"special"` without evaluating `entries`), balancing `state.depth`, and forwarding `hasTrailer` onto `ShowDoc.block(...)`.
  - Implement `formatProperty` (safe descriptor walk without invoking getters, hidden keys, symbol keys, `__proto__`, dimmed prototype properties), `formatSequence` returning `ShowComputationZ<FormattedEntries>` (`maxArrayLength` truncation with `hasTrailer: true`), and `formatEntries`.
  - _Requirements: R2.3, R2.5, R2.6, R4.2, R4.3, R4.4, R4.5, R7.4, R7.5, R7.8, R7.9, R7.10_

## 4. Modular built-in formatters

- [x] 4.1 Create `packages/base/src/data/Showable/formatters/primitives.ts` and `formatters/showable.ts`
  - Handle `undefined`, `null`, `string` (`maxStringLength` truncation in all layouts and multiline wrapping), `number`, `boolean`, `bigint`, and `symbol` in `primitives.ts`.
  - Implement `showableFormatter` using `getShowableMethod(value)` and calling `method.call(value)` lazily without executing getters in `showable.ts`.
  - _Requirements: R3.3, R7.1, R7.2, R7.5_

- [x] 4.2 Create `packages/base/src/data/Showable/formatters/array.ts` and `formatters/collections.ts`
  - Implement `arrayFormatter` with dense items, sparse `<N empty item(s)>`, `maxArrayLength`, extra non-index properties without duplicating indices, `groupable: true`, and `hasTrailer`.
  - Implement `concFormatter` (`groupable: true`), `setFormatter`, and `mapFormatter` in `collections.ts`.
  - _Requirements: R6.1, R6.4, R7.2, R7.3, R7.5_

- [x] 4.3 Create `packages/base/src/data/Showable/formatters/binary.ts`
  - Implement `typedArrayFormatter` (`groupable: true`, `showHidden` metadata), `arrayBufferFormatter` (native `byteLength` getter and detached buffer handling), and `dataViewFormatter` (native `DataView.prototype` getters).
  - _Requirements: R6.1, R7.2, R7.5, R7.6_

- [x] 4.4 Create `packages/base/src/data/Showable/formatters/builtins.ts` and `formatters/object.ts`
  - Implement `functionFormatter`, `regExpFormatter`, `dateFormatter` (including invalid `NaN` dates), `promiseFormatter`, `weakSetFormatter`, `weakMapFormatter`, and `pureFormatter` in `builtins.ts`.
  - Implement `objectFormatter` fallback for plain objects, null-prototype objects, class instances, `Symbol.toStringTag`, `showHidden`, and prototype properties in `object.ts`.
  - _Requirements: R7.2, R7.4, R7.5, R7.7_

- [x] 4.5 Create `packages/base/src/data/Showable/formatters.ts`
  - Export all built-in formatters and `defaultFormatters` in precedence order (`primitives`, `showableFormatter`, collections, arrays, binary, builtins, `objectFormatter`).
  - _Requirements: R2.4, R7.2_

## 5. Entry points, cleanup, and barrel updates

- [x] 5.1 Replace `packages/base/src/data/Showable/show.ts`
  - Implement and export `show(value, options?)` and `createShow(options?)`, providing resolved `ShowConfig` and `initialShowState` to `Pure` and passing the resulting `ShowDoc` to `render`.
  - Remove the old monolithic implementation (`ShowContext`, `getInspectionInfo`, `showWithOptions`, `_show`, `groupElements`, `budget`, etc.).
  - _Requirements: R1.1, R1.2, R1.3, R4.1, R5.2_

- [x] 5.2 Clean up `styles.ts`, `util.ts`, and update `packages/base/src/data/Showable.ts`
  - Remove unused `Style` and `GetStyle` types from `styles.ts` if unreferenced.
  - Remove unused `OBJECT_TYPE`, `ARRAY_TYPE`, `ARRAY_EXTRAS_TYPE`, and `PROTO_TYPE` constants from `util.ts`.
  - Update `packages/base/src/data/Showable.ts` to use the repository barrel codegen comment (`// codegen:start { preset: barrel, include: ./Showable/*.ts }`).
  - _Requirements: R7.11_

## 6. Workspace callers and `Symbol.showable` migration

- [x] 6.1 Migrate `Vector` and `Request` to `[Symbol.showable](): ShowComputation`
  - Update `packages/base/src/collection/immutable/Vector/definition.ts` to return `formatBlock({ summary: "Vector", prefix: ShowDoc.text("Vector"), open: "[", close: "]", groupable: true, entries: () => formatSequence(this) })`, forwarding `hasTrailer` from `FormattedEntries`.
  - Update `packages/query/src/Request.ts` to return `formatBlock` with `formatProperty`.
  - _Requirements: R3.4, R8.1_

- [x] 6.2 Replace `showWithOptions` calls with `show` across the monorepo
  - Update `packages/base/src/data/Cause/api/unified.ts`.
  - Update `packages/io/src/IO/api.ts`.
  - Update `packages/schema/src/ParseError/TreeFormatter.ts` and `packages/schema/src/utils.ts`.
  - Update `packages/test/src/control/TestConsole/definition.ts` and `packages/test/src/data/AssertionValue/api.ts`.
  - _Requirements: R1.4, R8.1_

## 7. Tests and validation

- [x] 7.1 Update and extend `packages/base/test/data/showable.test.ts`
  - Migrate all existing regression tests to the new API (null-prototype objects, inherited accessors including a throwing inherited accessor under `showableSymbol`, buffer/view native accessors and subclass safety, depth cutoff balancing siblings, `maxStringLength`, primitive and complex circular references, lazy depth cutoff, sparse arrays and extra properties, grouping array extras without invoking indexed getters, symbol enumerability, `getStringWidth`).
  - Add pluggability tests: `options.formatters`, overriding `Symbol.showable`, overriding built-ins, `overrideFormatters` (including unmatched fallback), and `createShow` reuse.
  - Add renderer tests: single-line layout precedence (8 short numbers with wide `breakLength`, `[1, 2]` with `maxArrayLength: 1` and wide `breakLength`), multiline wrap above `breakLength`, `compact: false`, `groupElements: true` vs `groupElements: false` on multiline arrays and typed arrays, truncated `Vector` (101 items with `maxArrayLength: 100`) with `groupElements: true` keeping its trailer on its own last line, `indentationLevel`, `colors: true`, partial `styles` inheriting `defaultShowStyle`, and custom ANSI `stylize` with `colors: false` stripping ANSI codes during width measurement.
  - _Requirements: R1.1–R1.4, R2.1–R2.6, R3.1–R3.4, R4.2–R4.5, R5.2–R5.6, R6.1–R6.6, R7.1–R7.11_

- [x] 7.2 Run build and test validation
  - Run `pnpm build`.
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`.
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/io --filter @fncts/query --filter @fncts/schema --filter @fncts/test test run`.
  - Inspect any downstream snapshot or exact-output differences caused by the simplified `groupColumns` formula.
  - _Requirements: R8.1, R8.2, R8.3_
