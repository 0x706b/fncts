# Design: Showable refactor

Status: Ready for review. Implementation is not authorized until approved.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).
Source: [Showable refactor design](../../designs/25-12-2026.showable-refactor.md).

## Overview

This design replaces the monolithic `util.inspect` port in `packages/base/src/data/Showable/show.ts` with three focused layers: a declarative `ShowDoc` syntax tree, a functional traversal engine built on `Pure` with a uniform `Formatter` pipeline, and a stateless `render` layout engine that supports optional simplified column grouping.

## Architecture

```
show(value, options?) / createShow(options?)
        │
        ▼  resolveShowConfig(options) -> ShowConfig
Pure<never, ShowState, ShowState, ShowConfig, never, ShowDoc>
        │  formatValue(value)
        │    ├─ cycle detection via ShowState (=== identity)
        │    └─ first matching Formatter in ShowConfig.formatters:
        │         1. options.formatters (user-provided)
        │         2. showableFormatter (Symbol.showable)
        │         3. built-in formatters (formatters/*.ts)
        │         4. objectFormatter (fallback)
        ▼  ShowDoc AST
render(doc, config)
        │  ├─ inline vs multiline Block layout (breakLength, compact, getStringWidth)
        │  ├─ optional groupColumns() for groupable Blocks
        │  └─ stylize() for Styled nodes
        ▼
      string
```

Separating traversal (`Pure`) from layout (`render`) means formatters never track indentation levels, ANSI stripping, or `breakLength` math. Keeping `Conc` and `Pure` formatters inside `packages/base/src/data/Showable/formatters/` avoids circular module dependencies within `@fncts/base`.

## Components and Interfaces

### 1. `packages/base/src/data/Showable/doc.ts` (new)

Defines the `ShowDoc` tagged union and constructors (`ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.concat`, `ShowDoc.lines`, `ShowDoc.block`, `ShowDoc.empty`).

- `Text`: literal unstyled string.
- `Styled`: text paired with a `ShowGroup` role from `styles.ts`.
- `Concat`: inline sequence of child `ShowDoc` nodes.
- `Lines`: explicit line-separated `ShowDoc` nodes (for multiline strings and custom multiline output).
- `Block`: delimited container with optional `prefix`, `open`/`close` delimiters, `entries`, optional `separator` (defaults to `","`), optional `groupable` (true for `Array`, `Conc`, `TypedArray`), and optional `hasTrailer` (keeps a trailing `... N more item(s)` entry on its own last line).

### 2. `packages/base/src/data/Showable/context.ts` (new)

Separates read-only configuration (`ShowConfig`, provided via `Environment<ShowConfig>` using `ShowConfigTag = Tag<ShowConfig>()`) from immutable traversal state (`ShowState`). Exports:

- `ShowOptions`: public partial options type accepted by `show` and `createShow`.
- `ShowConfig`: resolved runtime configuration (defaults + `stylize` + resolved `formatters`).
- `ShowConfigTag`: `Tag<ShowConfig>()` for `Pure` environment access.
- `ShowState`: `{ readonly seen: ReadonlyArray<unknown>; readonly circular: ReadonlyMap<unknown, number>; readonly depth: number }`.
- `ShowComputationZ<A>`: `Pure<never, ShowState, ShowState, ShowConfig, never, A>`.
- `ShowComputation`: `ShowComputationZ<ShowDoc>`.
- `resolveShowConfig(options?: Partial<ShowOptions>): ShowConfig`.
- `Pure` helpers: `getConfig`, `withConfig`, `getState`, and `initialShowState`.

Default values resolved by `resolveShowConfig`:

| Option | Default |
|---|---|
| `maxArrayLength` | `100` |
| `maxStringLength` | `100` |
| `breakLength` | `100` |
| `compact` | `3` |
| `colors` | `false` |
| `depth` | `3` |
| `showHidden` | `true` |
| `indentationLevel` | `0` |
| `groupElements` | `true` |
| `styles` | `defaultShowStyle` (partial `options.styles` merges over `defaultShowStyle` so unspecified groups inherit defaults) |
| `stylize` | `options?.stylize ?? (colors ? (str, group) => resolvedStyle[group](str) : stylizeNoColor)` |
| `formatters` | `options?.overrideFormatters ?? [...(options?.formatters ?? []), ...defaultFormatters]` |

### 3. `packages/base/src/data/Showable/definition.ts` (modified)

Changes `Showable` from a getter property returning `ShowComputationExternal` to a method, and checks property descriptors along the prototype chain so accessors are never executed:

```ts
export interface Showable {
  [showableSymbol](): ShowComputation;
}

export function getShowableMethod(value: object): (() => ShowComputation) | undefined {
  let current: object | null = value;
  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, showableSymbol);
    if (descriptor !== undefined) {
      return typeof descriptor.value === "function" ? (descriptor.value as () => ShowComputation) : undefined;
    }
    current = Object.getPrototypeOf(current);
  }
  return undefined;
}

export function isShowable(value: unknown): value is Showable {
  return isObject(value) && getShowableMethod(value) !== undefined;
}
```

### 4. `packages/base/src/data/Showable/formatter.ts` (new)

Provides the `Formatter` interface, typed constructor, traversal entry point, and shared building blocks used by both built-in and custom formatters:

- `Formatter` and `makeFormatter<A>(name, guard, format)`.
- `FormattedEntries`: `{ readonly entries: ReadonlyArray<ShowDoc>; readonly hasTrailer?: boolean }`.
- `formatValue(value)`: looks up `ShowConfig.formatters`, handles cycle detection for objects/functions using `===` against `state.seen`, assigns IDs in a new `Map` copy for `state.circular`, invokes the first matching formatter with updated immutable `seen`, restores `seen`, and prepends `<ref *N> ` if the object was referenced circularly.
- `formatBlock(args)`: checks `state.depth > config.depth` before evaluating lazy `entries: () => ShowComputationZ<ReadonlyArray<ShowDoc> | FormattedEntries>`. When exceeded, returns `ShowDoc.styled(\`[${args.summary}]\`, "special")`. Otherwise increments `state.depth`, evaluates `entries`, decrements `state.depth`, extracts `{ entries, hasTrailer }`, and returns `ShowDoc.block({ ...args, entries, hasTrailer })`.
- `formatProperty(value, key, options?)`: reads descriptors along the prototype chain without invoking getters, handles non-enumerable keys, symbol keys, `__proto__`, `keyStrRegExp`, and dimmed prototype styling.
- `formatSequence(values, options?)`: returns `ShowComputationZ<FormattedEntries>`, formatting up to `maxArrayLength` elements and appending `... N more item(s)` with `hasTrailer: true` when truncated.
- `formatEntries(entries)`: formats key/value or custom `ShowDoc` entry arrays.

### 5. `packages/base/src/data/Showable/formatters/` and `formatters.ts` (new)

`formatters.ts` re-exports all built-in formatters and defines `defaultFormatters` in precedence order:

1. `formatters/primitives.ts`: `undefined`, `null`, `string` (with `maxStringLength` truncation across all layouts and multiline wrapping), `number`, `boolean`, `bigint`, `symbol`.
2. `formatters/showable.ts`: `showableFormatter` calls `getShowableMethod(value)` and invokes `method.call(value)` lazily without executing getters.
3. `formatters/collections.ts`: `concFormatter`, `setFormatter`, `mapFormatter`.
4. `formatters/array.ts`: `arrayFormatter` handling dense arrays, sparse arrays (`<N empty item(s)>`), `maxArrayLength`, and extra non-index properties without duplicating indices.
5. `formatters/binary.ts`: `typedArrayFormatter`, `arrayBufferFormatter` (handling detached buffers and native `byteLength`), and `dataViewFormatter` (reading `byteLength`, `byteOffset`, `buffer` via native `DataView.prototype` getters).
6. `formatters/builtins.ts`: `functionFormatter`, `regExpFormatter`, `dateFormatter` (including invalid `Date`), `promiseFormatter`, `weakSetFormatter`, `weakMapFormatter`, and `pureFormatter`.
7. `formatters/object.ts`: `objectFormatter` fallback for plain objects, null-prototype objects, class instances, `Symbol.toStringTag`, `showHidden`, and prototype properties.

### 6. `packages/base/src/data/Showable/render.ts` (new)

Stateless string renderer `render(doc: ShowDoc, config: ShowConfig): string`.

- Tracks current indentation level as a local argument during recursion (starting at `config.indentationLevel`).
- Always strips ANSI escape sequences when measuring text width by calling `getStringWidth(str, true)`, regardless of `config.colors`, so custom ANSI `stylize` functions never distort wrapping or column padding.
- Evaluates layout in strict order:
  1. Single-line layout first: when `Number(config.compact) >= 1`, the full block (including any trailer) fits within `config.breakLength` measured with `getStringWidth(str, true)`, and neither prefix nor rendered entries contain `\n`, render on a single line. (A `groupable` block or a block with `hasTrailer: true` stays on a single line if it fits.)
  2. Multiline layout otherwise: indent by two spaces per nesting level.
     - Call `groupColumns(entries, renderedEntries, availableWidth, options)` only in multiline mode when `config.groupElements` is `true`, `Number(config.compact) >= 1`, `block.groupable` is `true`, and body entry count (excluding any trailer) is greater than `6`.
     - If `block.hasTrailer` is `true`, exclude the final entry from column rows and emit it on its own last line.
- `groupColumns` computes column count directly from `availableWidth` and the widest entry (capped at `Math.min(Number(config.compact) * 4, 15)`), eliminating the old `approxCharHeights` / `averageBias` heuristic.
- Right-alignment for numeric columns is determined by inspecting whether body `ShowDoc` entries are `Styled` nodes with group `"number"` or `"bigint"`. No descriptors are read from the original JS value, so indexed getters never execute during layout.

### 7. Entry points, utilities, and barrel files

- `packages/base/src/data/Showable/show.ts`: exports `show(value, options?)` and `createShow(options?)`.
- `packages/base/src/data/Showable/styles.ts`: keep `ShowGroup`, `ShowStyle`, `defaultShowStyle`, `StyleFunction`, `stylizeWithColor`, `stylizeNoColor`; remove unused `Style` and `GetStyle` if unreferenced.
- `packages/base/src/data/Showable/util.ts`: keep string escaping, Unicode width, hex, and constructor/prototype helpers; remove unused `OBJECT_TYPE`, `ARRAY_TYPE`, `ARRAY_EXTRAS_TYPE`, and `PROTO_TYPE` integer flags.
- `packages/base/src/data/Showable.ts`: update to codegen barrel `// codegen:start { preset: barrel, include: ./Showable/*.ts }`.

### 8. Callers and `Symbol.showable` implementors

- `packages/base/src/collection/immutable/Vector/definition.ts`: migrate `[Symbol.showable]` to a method using `formatBlock({ summary: "Vector", prefix: ShowDoc.text("Vector"), open: "[", close: "]", groupable: true, entries: () => formatSequence(this) })`, where `formatSequence` returns `FormattedEntries` so `hasTrailer` propagates automatically.
- `packages/query/src/Request.ts`: migrate `[Symbol.showable]` to a method using `formatBlock` and `formatProperty`.
- Replace `showWithOptions` with `show` in:
  - `packages/base/src/data/Cause/api/unified.ts`
  - `packages/io/src/IO/api.ts`
  - `packages/schema/src/ParseError/TreeFormatter.ts`
  - `packages/schema/src/utils.ts`
  - `packages/test/src/control/TestConsole/definition.ts`
  - `packages/test/src/data/AssertionValue/api.ts`

## Data Models

```ts
export type ShowDoc =
  | { readonly _tag: "Text"; readonly text: string }
  | { readonly _tag: "Styled"; readonly text: string; readonly group: ShowGroup }
  | { readonly _tag: "Concat"; readonly docs: ReadonlyArray<ShowDoc> }
  | { readonly _tag: "Lines"; readonly lines: ReadonlyArray<ShowDoc> }
  | {
      readonly _tag: "Block";
      readonly prefix?: ShowDoc;
      readonly open: string;
      readonly close: string;
      readonly entries: ReadonlyArray<ShowDoc>;
      readonly separator?: string;
      readonly groupable?: boolean;
      readonly hasTrailer?: boolean;
    };

export interface ShowOptions {
  readonly maxArrayLength: number;
  readonly maxStringLength: number;
  readonly breakLength: number;
  readonly compact: number | boolean;
  readonly colors: boolean;
  readonly depth: number;
  readonly showHidden: boolean;
  readonly indentationLevel: number;
  readonly groupElements: boolean;
  readonly styles: Partial<ShowStyle>;
  readonly stylize: StyleFunction;
  readonly formatters: ReadonlyArray<Formatter>;
  readonly overrideFormatters: ReadonlyArray<Formatter>;
}

export interface FormattedEntries {
  readonly entries: ReadonlyArray<ShowDoc>;
  readonly hasTrailer?: boolean;
}

export interface ShowState {
  readonly seen: ReadonlyArray<unknown>;
  readonly circular: ReadonlyMap<unknown, number>;
  readonly depth: number;
}

export interface Formatter {
  readonly name: string;
  readonly format: (value: unknown) => Maybe<ShowComputation>;
}
```

## Key Decisions

### Decision: Declarative `ShowDoc` AST vs direct string building

**Context:** Formatters need to express nested structures, colors, truncation trailers, and optional column grouping without duplicating indentation or width math.
**Options Considered:**
1. Direct `ShowComputation` returning strings with helpers — Pros: fewer intermediate objects / Cons: formatters remain coupled to indentation state and column grouping requires inspecting original JS values or raw ANSI strings.
2. Declarative `ShowDoc` AST rendered by a stateless `render` function — Pros: cleanly separates structure from layout, removes indentation from `ShowState`, enables AST-driven numeric right-alignment in `groupColumns` / Cons: small extra allocation per node.
**Decision:** Declarative `ShowDoc` AST.
**Rationale:** Explicitly selected to maximize modularity and simplify both formatters and column grouping.

### Decision: Separated `Pure` environment and immutable state with `===` identity

**Context:** The previous `ShowContext` mixed static options with mutable `seen.push`/`pop` and used `HashMap` for `circular`.
**Options Considered:**
1. Keep single `ShowContext` state — Pros: smaller change / Cons: mixes config with traversal state.
2. Separate `Environment<ShowConfig>` (`ShowConfigTag`) and immutable `ShowState` using `ReadonlyArray` and `ReadonlyMap` — Pros: clean functional separation, avoids false circular hits from structural equality, eliminates mutation / Cons: one `Tag` lookup per recursive call (acceptable with a single `ShowConfig` tag).
**Decision:** Separated `Environment<ShowConfig>` and immutable `ShowState` with `===` identity.
**Rationale:** Retains functional state management in `Pure` while fixing structural-equality and mutation pitfalls.

### Decision: Composable formatter pipeline with `Symbol.showable` as a formatter

**Context:** Built-in types were hardcoded in a 150-line `if/else` chain (`getInspectionInfo`), and there was no way to inject or override formatters.
**Options Considered:**
1. Global mutable registry — Pros: zero-config registration / Cons: hidden import-order side effects.
2. `Symbol.showable` always winning over custom formatters — Pros: type owns its display / Cons: callers cannot override a type's formatting for logging/debugging.
3. Ordered `Formatter` pipeline with custom formatters -> `Symbol.showable` -> built-in formatters -> plain-object fallback — Pros: explicit, pure, testable, full override power / Cons: callers pass custom formatters via `options` or `createShow`.
**Decision:** Ordered `Formatter` pipeline with custom formatters first.
**Rationale:** Pure and predictable precedence with uniform modularity across built-in and custom formatters.

### Decision: Optional simplified AST-driven `groupColumns`

**Context:** Node's `groupElements` alignment heuristic was complex (`approxCharHeights`, `averageBias`) and read property descriptors off the original array.
**Options Considered:**
1. Remove `groupElements` entirely — Pros: simplest renderer / Cons: long numeric arrays become harder to scan.
2. Keep verbatim Node heuristic — Pros: identical column counts / Cons: carries obscure math and source-value coupling into `render`.
3. Keep behind `groupElements` option (default `true`) with simplified width-based column count and AST-based numeric alignment — Pros: retains readable columns, removes JS-value coupling and getter risk, stays small and optional / Cons: exact column counts may differ slightly from Node's heuristic.
**Decision:** Optional simplified `groupColumns` in `render.ts`.
**Rationale:** Directly requested by the user while aligning with the `ShowDoc` architecture.

### Decision: Unified `show(value, options?)` and `createShow(options?)`

**Context:** `show` and `showWithOptions` duplicated entry points.
**Options Considered:**
1. Keep `show`, `showWithOptions`, and add `createShow` — Pros: compatible / Cons: redundant API surface.
2. Replace `showWithOptions` with `show(value, options?)` and add `createShow(options?)` — Pros: minimal, idiomatic API / Cons: breaking change across 6 call sites.
**Decision:** Unified `show` + `createShow`.
**Rationale:** Clean API surface; breaking changes were explicitly approved.

## Error Handling and Safety

- **Getter safety:** `getShowableMethod` / `isShowable` inspect property descriptors along the prototype chain and accept only function-valued data properties, never executing accessors. `formatProperty` inspects descriptors directly and formats accessors as `[Getter]`, `[Getter/Setter]`, or `Setter` without invoking them. `arrayBufferFormatter` and `dataViewFormatter` call native prototype getters so subclass overrides never run. `groupColumns` inspects `ShowDoc` nodes so indexed getters never run.
- **Detached buffers:** `arrayBufferFormatter` catches `TypeError` when constructing `new Uint8Array(value)` and renders `(detached)`.
- **Invalid dates:** `dateFormatter` checks `Number.isNaN(value.getTime())` and uses `toString()` instead of `toISOString()`.
- **Null-prototype objects:** `getConstructorName` and `getPrefix` handle `null` prototypes cleanly.
- **Circular references:** Detected centrally in `formatValue` before invoking the formatter; primitives and non-objects bypass cycle tracking, and `seen` is restored on return.
- **Depth cutoff:** Checked lazily in `formatBlock` before evaluating `entries`.
- **Empty `overrideFormatters`:** If no formatter matches in a caller-supplied `overrideFormatters` list, `formatValue` returns `ShowDoc.text(String(value))` safely (or `"[object]"` if string coercion throws).

## Testing Strategy

Update and expand `packages/base/test/data/showable.test.ts`:

- **Regression suite:** null-prototype objects, inherited accessors not invoked (including a throwing inherited accessor under `showableSymbol`), `ArrayBuffer`/`SharedArrayBuffer`/`DataView` native accessors and subclass safety, depth cutoff balancing siblings, `maxStringLength` across all layouts, circular references on primitive and complex custom values, lazy depth cutoff on custom blocks, sparse arrays and extra array properties, grouping array extras without invoking indexed getters, symbol enumerability, and `getStringWidth`.
- **Pluggability suite:** custom `Formatter` via `show(value, { formatters: [...] })`, overriding a `Symbol.showable` type, overriding a built-in type (`Date`, `Array`), `overrideFormatters` replacement (including unmatched fallback), and `createShow` reuse.
- **Renderer suite:** single-line compact layout below `breakLength` (including 8 short numbers with a wide `breakLength`, and `[1, 2]` with `maxArrayLength: 1` and a wide `breakLength`), multiline wrap above `breakLength`, `compact: false`, `groupElements: true` vs `groupElements: false` on multiline arrays and typed arrays, truncated `Vector` (101 items with `maxArrayLength: 100`) with `groupElements: true` keeping its trailer on its own last line, nested `indentationLevel`, ANSI colors (`colors: true`), partial `styles` inheriting `defaultShowStyle` for unspecified groups, and custom ANSI `stylize` with `colors: false` still stripping ANSI codes during width measurement.

Validation commands from repository root:

```bash
pnpm build
pnpm build-pack && CI=1 pnpm --filter @fncts/base test run
pnpm build-pack && CI=1 pnpm --filter @fncts/io --filter @fncts/query --filter @fncts/schema --filter @fncts/test test run
```
