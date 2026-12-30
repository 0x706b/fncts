# Requirements: Showable refactor

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).
Source: [Showable refactor design](../../designs/25-12-2026.showable-refactor.md).

## Goal and scope

Refactor `packages/base/src/data/Showable/` to replace the monolithic `util.inspect` port with a modular, pluggable formatting pipeline built on `Pure` and a declarative `ShowDoc` syntax tree, while keeping functional state management.

This refactor covers:

- `packages/base/src/data/Showable/` and its barrel file `packages/base/src/data/Showable.ts`.
- The two `Symbol.showable` implementors: `Vector` (`packages/base/src/collection/immutable/Vector/definition.ts`) and `Request` (`packages/query/src/Request.ts`).
- All existing callers of `show` and `showWithOptions` across `@fncts/base`, `@fncts/io`, `@fncts/query`, `@fncts/schema`, and `@fncts/test`.
- The `Showable` test suite (`packages/base/test/data/showable.test.ts`).

Out of scope:

- The `2 ** 27` character output budget tracker is removed.
- Unrelated types in `@fncts/base` or other packages will not receive new `Symbol.showable` implementations as part of this refactor.
- Backwards compatibility for `showWithOptions`, `ShowComputationExternal`, `showComputationPrimitive`, `showComputationComplex`, and `_show` is explicitly dropped in favor of the new API.

## Terms and users

- A library consumer calls `show(value, options?)` or `createShow(options?)` to turn arbitrary values into readable strings.
- A custom type author implements `[Symbol.showable](): ShowComputation` or supplies a `Formatter` to customize how values render.
- A package maintainer maintains `Showable`, its built-in formatters, its layout renderer, its callers, and its test suite.
- A formatter pipeline is an ordered list of `Formatter` values consulted from first to last until one matches the input value.
- `ShowDoc` is a declarative document tree returned by formatters and rendered into a string by a stateless renderer.

## R1. Unified top-level API and reusable show functions

As a library consumer, I want a single `show` function and a `createShow` factory so that I can format values with one-off options or reuse a configured formatter without duplicating option objects.

### Acceptance criteria

1. WHEN a caller invokes `show(value)`, THEN the system SHALL format `value` using the default configuration: `depth: 3`, `colors: false`, `compact: 3`, `breakLength: 100`, `maxArrayLength: 100`, `maxStringLength: 100`, `showHidden: true`, `indentationLevel: 0`, and `groupElements: true`, with `styles` defaulting to `defaultShowStyle`.
2. WHEN a caller invokes `show(value, options)`, THEN the system SHALL merge `options` over the default configuration and format `value`.
3. WHEN a caller provides `options.styles` AND `options.colors` is `true` (and no `options.stylize` override is given), THEN the system SHALL apply `options.styles[group]` when defined and inherit `defaultShowStyle[group]` for unspecified groups.
4. WHEN a caller invokes `createShow(options?)`, THEN the system SHALL return a function `(value: unknown) => string` that resolves the configuration once and reuses it on every call.
5. IF an API caller previously used `showWithOptions`, THEN the codebase SHALL migrate that caller to `show`.

## R2. Pluggable formatter pipeline and precedence

As a library consumer or custom type author, I want to add or replace value formatters through a uniform interface so that I can extend or override formatting for any type.

### Acceptance criteria

1. WHEN a caller provides `options.formatters`, THEN the system SHALL evaluate the pipeline in order `[...options.formatters, ...defaultFormatters]`.
2. WHEN a caller provides `options.overrideFormatters`, THEN the system SHALL evaluate only that exact list instead of `defaultFormatters`.
3. WHEN multiple formatters could match a value, THEN the system SHALL invoke only the first matching formatter.
4. WHEN using the default pipeline (or `options.formatters`), THEN the precedence order SHALL be: custom formatters, then `Symbol.showable`, then built-in formatters, then the plain-object fallback.
5. WHEN a custom type author defines a typed formatter with `makeFormatter`, THEN the system SHALL apply the type guard and pass the narrowed value to the format callback without requiring manual casts.
6. IF no formatter in `overrideFormatters` matches a value, THEN the system SHALL fall back to a safe string representation without throwing.

## R3. `Symbol.showable` protocol

As a custom type author, I want to define `[Symbol.showable]()` as a method returning a `ShowComputation` so that plain object literals and classes remain lazy by default.

### Acceptance criteria

1. WHEN an object defines `[showableSymbol]` as a function-valued data property (own or inherited on the prototype chain), THEN `isShowable(value)` SHALL return `true` without invoking any getter.
2. WHEN an object defines `[showableSymbol]` as a non-function value or as an accessor property (getter/setter), THEN `isShowable(value)` SHALL return `false` without invoking the accessor.
3. WHEN the `showableFormatter` matches a `Showable` value, THEN it SHALL look up the function-valued data descriptor and invoke `descriptor.value.call(value)` lazily during traversal without invoking any getter.
4. WHEN `Vector` or `Request` is formatted, THEN its `[Symbol.showable]()` method SHALL produce a `ShowDoc` using the shared `formatBlock`, `formatSequence`, or `formatProperty` helpers, and `formatSequence` SHALL propagate `hasTrailer` to `formatBlock` when truncated.

## R4. Functional environment and immutable state management

As a package maintainer, I want configuration and traversal state separated in `Pure` with no in-place mutation so that formatting logic is predictable and safe across nested and sibling branches.

### Acceptance criteria

1. WHEN a formatter runs inside `Pure`, THEN it SHALL read resolved options and formatters from `Environment<ShowConfig>` via `ShowConfigTag` rather than from mutable state.
2. WHEN the traversal engine enters and exits nested values, THEN it SHALL update `ShowState` (`seen`, `circular`, `depth`) immutably without calling `push` or `pop` on shared arrays.
3. WHEN tracking circular references in `ShowState`, THEN the system SHALL compare objects by JavaScript reference identity (`===`) rather than structural equality (`HashMap`).
4. WHEN two distinct objects are structurally equal, THEN the system SHALL NOT treat the second object as a circular reference to the first.
5. WHEN a sibling branch finishes formatting, THEN `state.depth` and `state.seen` SHALL be restored so subsequent siblings see the same depth and ancestry.

## R5. Declarative `ShowDoc` and stateless layout rendering

As a package maintainer, I want formatters to return a declarative `ShowDoc` tree rendered by a stateless renderer so that formatters never track indentation levels, ANSI stripping, or line-wrapping math.

### Acceptance criteria

1. WHEN a formatter builds output, THEN it SHALL construct `ShowDoc` values using the tagged union cases `Text`, `Styled`, `Concat`, `Lines`, and `Block`.
2. WHEN `render` processes a `Block`, THEN it SHALL evaluate single-line layout first: if `Number(config.compact) >= 1` AND all rendered entries (including any trailer) fit within `config.breakLength` (measured with `getStringWidth(str, true)`) AND neither the prefix nor entries contain newlines, THEN `render` SHALL output the block on a single line.
3. WHEN `render` processes a `Block` that does not meet single-line conditions (or when `config.compact` is `false`), THEN `render` SHALL output a multiline block indented by two spaces per nesting level starting from `config.indentationLevel`.
4. WHEN measuring rendered text width for `breakLength` or column padding, THEN `render` SHALL always strip ANSI escape sequences via `getStringWidth(str, true)`, regardless of `config.colors`, so that custom ANSI `stylize` functions never distort layout.
5. WHEN `config.colors` is `true` (or a custom `stylize` function is provided), THEN `render` SHALL apply the resolved style function (inheriting `defaultShowStyle` for groups not specified in `options.styles`) to `Styled` nodes.
6. WHEN `config.colors` is `false` and no custom `stylize` function is provided, THEN `render` SHALL emit `Styled` text without ANSI escape codes.

## R6. Optional simplified column grouping

As a library consumer, I want multiline array-like values to optionally group elements into aligned columns so that large flat arrays stay compact and readable without obscure heuristics.

### Acceptance criteria

1. WHEN a `Block` is rendered multiline (single-line layout from R5.2 does not apply) AND `config.groupElements` is `true` AND `Number(config.compact) >= 1` AND the `Block` has `groupable: true` with more than 6 body entries (excluding any trailer), THEN `render` SHALL arrange body entries into aligned columns using the available width and widest entry.
2. WHEN a `Block` fits on a single line under R5.2, THEN `render` SHALL output it on a single line even if `groupable` is `true`, body entries exceed 6, or `hasTrailer` is `true`.
3. WHEN computing column count, THEN `render` SHALL cap the count at `Math.min(Number(config.compact) * 4, 15)`.
4. WHEN determining whether to right-align numeric entries in columns, THEN `render` SHALL inspect the `ShowDoc` entries (`Styled` nodes with group `"number"` or `"bigint"`) rather than reading property descriptors from the original JavaScript value.
5. WHEN a `groupable` `Block` is rendered multiline AND has `hasTrailer: true`, THEN `render` SHALL place the trailing `... N more item(s)` entry on its own last line rather than inside a column row.
6. WHEN `config.groupElements` is `false`, THEN `render` SHALL NOT arrange entries into multiple columns and SHALL render multiline blocks one entry per line.

## R7. Modular built-in formatters and safety guarantees

As a library consumer, I want built-in formatters organized into focused modules while keeping all core formatting and safety behaviors intact.

### Acceptance criteria

1. WHEN formatting primitives (`undefined`, `null`, `string`, `number`, `boolean`, `bigint`, `symbol`), THEN the primitives formatter SHALL apply `maxStringLength` truncation in all layouts (single-line, multiline, compact, non-compact) and wrap long strings across lines when appropriate.
2. WHEN formatting `Array`, `Conc`, `Set`, `Map`, `TypedArray`, `ArrayBuffer`/`SharedArrayBuffer`, `DataView`, `Function`, `RegExp`, `Date`, `Promise`, `WeakSet`, `WeakMap`, `Pure`, or plain/class/null-prototype objects, THEN the system SHALL dispatch to the corresponding modular formatter under `packages/base/src/data/Showable/formatters/`.
3. WHEN formatting sparse arrays, THEN `arrayFormatter` SHALL render holes as `<N empty item(s)>`, respect `maxArrayLength`, and include extra non-index properties without duplicating array indices.
4. WHEN formatting objects with `showHidden: true` or `showHidden: false`, THEN property listing and symbol keys SHALL respect enumerability.
5. WHEN checking `Symbol.showable`, inspecting object properties, prototype properties, array extras, or `ArrayBuffer`/`SharedArrayBuffer`/`DataView` metadata, THEN formatters SHALL NOT invoke inherited getters, indexed getters, or subclass-overridden native metadata getters.
6. WHEN an `ArrayBuffer` is detached, THEN `arrayBufferFormatter` SHALL render `(detached)` without throwing.
7. WHEN a `Date` is invalid (`NaN` timestamp), THEN `dateFormatter` SHALL render `date.toString()` instead of throwing on `toISOString()`.
8. WHEN an object contains a circular reference, THEN the system SHALL emit `[Circular *N]` at the back-edge and `<ref *N> ` before the root occurrence.
9. WHEN a primitive custom `Showable` value appears multiple times or inside a cyclic parent, THEN it SHALL NOT remain on the cycle stack.
10. WHEN `state.depth > config.depth` before entering a block, THEN `formatBlock` SHALL return `[summary]` styled as `"special"` without evaluating the lazy `entries` computation.
11. WHEN measuring Unicode display widths, THEN `getStringWidth` SHALL count complete Unicode code points (full-width and zero-width handling) and strip ANSI escape sequences whenever measuring rendered output.

## R8. Workspace migration and validation

As a package maintainer, I want all affected packages updated and validated so that the refactor leaves the monorepo green.

### Acceptance criteria

1. WHEN `pnpm build` runs from the repository root, THEN all packages SHALL type-check and build without errors.
2. WHEN `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run` runs, THEN all `@fncts/base` tests (including migrated and new `Showable` tests) SHALL pass.
3. WHEN `pnpm build-pack && CI=1 pnpm --filter @fncts/io --filter @fncts/query --filter @fncts/schema --filter @fncts/test test run` runs, THEN all downstream package tests SHALL pass.
