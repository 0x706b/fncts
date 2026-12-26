# Design: ShowDoc tsplus refactor

Status: Approved design. Ready for implementation.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).

## Overview

This design refactors `ShowDoc` from the single-file plain union and object literal in `packages/base/src/data/Showable/doc.ts` into a lightweight tsplus interface-union module at `packages/base/src/data/Showable/ShowDoc/` with an adjacent barrel file `packages/base/src/data/Showable/ShowDoc.ts`. It follows the lightweight interface-union pattern used in `packages/base/src/data/ExecutionStrategy.ts` and `packages/base/src/data/TraceElement/definition.ts`, paired with `const enum` tagging and record-based `match` matching `packages/base/src/data/Datum/api.ts`.

The runtime representation of `ShowDoc` nodes remains plain object literals. All formatting, wrapping, column-grouping, and ANSI-styling behavior stays unchanged.

## Architecture

```
packages/base/src/data.ts
  └─ export type {} from "./data/Showable.js"   (ambient tsplus visibility)

packages/base/src/data/Showable.ts              (barrel: ./Showable/*.ts)
  ├─ ./Showable/ShowDoc.js                      (barrel: ./ShowDoc/*.ts)
  │    ├─ ./ShowDoc/definition.js               (ShowDocTag, variants, ShowDoc type/companion, guards)
  │    ├─ ./ShowDoc/constructors.js             (@@ static fncts.ShowDocOps: text..empty)
  │    └─ ./ShowDoc/api.js                      (@@ getter dim, @@ pipeable match)
  ├─ ./Showable/render.js                       (@@ pipeable fncts.ShowDoc render)
  ├─ ./Showable/formatter.js                    (uses ShowDoc.* and propDoc.dim)
  ├─ ./Showable/show.js                         (calls .render(config))
  ├─ ./Showable/context.js                      (imports type ShowDoc)
  └─ ./Showable/formatters.js                   (formatters/*.ts import ShowDoc)
```

Splitting `ShowDoc` into `definition.ts`, `constructors.ts`, and `api.ts` keeps AST definitions, construction, and transformations separated while keeping the layout engine in `render.ts` so `ShowDoc/api.ts` stays focused on AST operations.

## Components and Interfaces

### 1. `packages/base/src/data/Showable/ShowDoc/definition.ts` (new)

Defines:

- `export const enum ShowDocTag`: `Text`, `Styled`, `Concat`, `Lines`, `Block`.
- Named variant interfaces: `Text`, `Styled`, `Concat`, `Lines`, `Block`.
- `export type ShowDoc = Text | Styled | Concat | Lines | Block;`, annotated with both `@@ type fncts.ShowDoc` and `@@ companion fncts.ShowDocOps` in the same JSDoc comment.
- No separate companion interface or runtime `ShowDoc` object. The compiler resolves `ShowDoc.*` through the companion annotation.
- Five fluent type guards, each annotated with `@@ fluent fncts.ShowDoc <name>`:
  - `isText(self: ShowDoc): self is Text`
  - `isStyled(self: ShowDoc): self is Styled`
  - `isConcat(self: ShowDoc): self is Concat`
  - `isLines(self: ShowDoc): self is Lines`
  - `isBlock(self: ShowDoc): self is Block`

### 2. `packages/base/src/data/Showable/ShowDoc/constructors.ts` (new)

Exports each constructor annotated with `@@ static fncts.ShowDocOps <name>`:

- `text(text: string): ShowDoc`
- `styled(text: string, group: ShowGroup): ShowDoc`
- `concat(...docs: ReadonlyArray<ShowDoc>): ShowDoc`
- `lines(lines: ReadonlyArray<ShowDoc>): ShowDoc`
- `block(args: Omit<Block, "_tag">): ShowDoc`
- `empty: ShowDoc` (`{ _tag: ShowDocTag.Text, text: "" }`)

Imports `type Block`, `type ShowDoc`, and `ShowDocTag` from `@fncts/base/data/Showable/ShowDoc/definition`, and `type ShowGroup` from `@fncts/base/data/Showable/styles`.

### 3. `packages/base/src/data/Showable/ShowDoc/api.ts` (new)

Provides AST operations on `ShowDoc`:

- `dim`: annotated `/** @@ getter fncts.ShowDoc dim */`, recursively converting `Text` and non-`"dim"` `Styled` nodes to `Styled` with group `"dim"`, and recursing through `Concat.docs`, `Lines.lines`, `Block.prefix` (when defined), and `Block.entries` while preserving other `Block` fields. Uses `switch (self._tag)` on `ShowDocTag` and imports constructors directly from `@fncts/base/data/Showable/ShowDoc/constructors` so the module has no self-referential ambient dependency.
- `match`: annotated `/** @@ pipeable fncts.ShowDoc match */`, accepting `{ Text, Styled, Concat, Lines, Block }` handler functions that receive the narrowed variant interface and returning the union of handler return types (matching the record-based convention in `packages/base/src/data/Datum/api.ts`).

### 4. `packages/base/src/data/Showable/ShowDoc.ts` (new)

Barrel file managed by the repository codegen plugin:

```ts
// codegen:start { preset: barrel, include: ./ShowDoc/*.ts }
export * from "./ShowDoc/api.js";
export * from "./ShowDoc/constructors.js";
export * from "./ShowDoc/definition.js";
// codegen:end
```

### 5. `packages/base/src/data/Showable/doc.ts` (removed) and `packages/base/src/data/Showable.ts` (modified)

- Delete `packages/base/src/data/Showable/doc.ts`.
- Update `packages/base/src/data/Showable.ts` so its existing `// codegen:start { preset: barrel, include: ./Showable/*.ts }` block replaces `./Showable/doc.js` with `./Showable/ShowDoc.js` (in codegen sort order).

### 6. `packages/base/src/data/Showable/render.ts` (modified)

- Update import from `@fncts/base/data/Showable/doc` to import `type { Block, ShowDoc }` and `{ ShowDocTag }` from `@fncts/base/data/Showable/ShowDoc`.
- Convert `render` to pipeable form:

```ts
/**
 * @@ pipeable fncts.ShowDoc render
 */
export function render(config: ShowConfig) {
  return (self: ShowDoc): string => {
    return renderDoc(self, config, config.indentationLevel);
  };
}
```

- Switch on `ShowDocTag.Text`, `ShowDocTag.Styled`, `ShowDocTag.Concat`, `ShowDocTag.Lines`, and `ShowDocTag.Block` in `renderDoc`.
- Change `renderBlock`'s `doc` parameter type from `Extract<ShowDoc, { readonly _tag: "Block" }>` to `Block`.
- Change `isNumericDoc(doc)` from `doc._tag === "Styled" && ...` to `doc.isStyled() && (doc.group === "number" || doc.group === "bigint")`.

### 7. Internal callers (modified)

- `packages/base/src/data/Showable/show.ts`: drop the `render` import and change `render(formatValue(value).provideEnvironment(env).unsafeRunStateResult(initialShowState), config)` to `formatValue(value).provideEnvironment(env).unsafeRunStateResult(initialShowState).render(config)`.
- `packages/base/src/data/Showable/formatter.ts`: update import from `@fncts/base/data/Showable/doc` to `@fncts/base/data/Showable/ShowDoc`, delete the private `dimDoc` helper, and replace `dimDoc(propDoc)` with `propDoc.dim`.
- `packages/base/src/data/Showable/context.ts`: update `import type { ShowDoc }` path from `@fncts/base/data/Showable/doc` to `@fncts/base/data/Showable/ShowDoc`.
- `packages/base/src/data/Showable/formatters/{primitives,showable,array,collections,binary,builtins,object}.ts`: update `import { ShowDoc }` path from `@fncts/base/data/Showable/doc` to `@fncts/base/data/Showable/ShowDoc`.

External callers that import `ShowDoc` from `@fncts/base/data/Showable` (`packages/base/src/collection/immutable/Vector/definition.ts`, `packages/query/src/Request.ts`, and `packages/base/test/data/showable.test.ts`) require no import changes.

## Data Models

```ts
import type { ShowGroup } from "@fncts/base/data/Showable/styles";

export const enum ShowDocTag {
  Text = "Text",
  Styled = "Styled",
  Concat = "Concat",
  Lines = "Lines",
  Block = "Block",
}

export interface Text {
  readonly _tag: ShowDocTag.Text;
  readonly text: string;
}

export interface Styled {
  readonly _tag: ShowDocTag.Styled;
  readonly text: string;
  readonly group: ShowGroup;
}

export interface Concat {
  readonly _tag: ShowDocTag.Concat;
  readonly docs: ReadonlyArray<ShowDoc>;
}

export interface Lines {
  readonly _tag: ShowDocTag.Lines;
  readonly lines: ReadonlyArray<ShowDoc>;
}

export interface Block {
  readonly _tag: ShowDocTag.Block;
  readonly prefix?: ShowDoc;
  readonly open: string;
  readonly close: string;
  readonly entries: ReadonlyArray<ShowDoc>;
  readonly separator?: string;
  readonly groupable?: boolean;
  readonly hasTrailer?: boolean;
}

/**
 * @@ type fncts.ShowDoc
 * @@ companion fncts.ShowDocOps
 */
export type ShowDoc = Text | Styled | Concat | Lines | Block;
```

### `match` signature

```ts
/**
 * @@ pipeable fncts.ShowDoc match
 */
export function match<A, B, C, D, E>(cases: {
  Text: (doc: Text) => A;
  Styled: (doc: Styled) => B;
  Concat: (doc: Concat) => C;
  Lines: (doc: Lines) => D;
  Block: (doc: Block) => E;
}) {
  return (self: ShowDoc): A | B | C | D | E => {
    switch (self._tag) {
      case ShowDocTag.Text:
        return cases.Text(self);
      case ShowDocTag.Styled:
        return cases.Styled(self);
      case ShowDocTag.Concat:
        return cases.Concat(self);
      case ShowDocTag.Lines:
        return cases.Lines(self);
      case ShowDocTag.Block:
        return cases.Block(self);
    }
  };
}
```

### `dim` signature

```ts
/**
 * @@ getter fncts.ShowDoc dim
 */
export function dim(self: ShowDoc): ShowDoc {
  switch (self._tag) {
    case ShowDocTag.Text:
      return styled(self.text, "dim");
    case ShowDocTag.Styled:
      return self.group === "dim" ? self : styled(self.text, "dim");
    case ShowDocTag.Concat:
      return concat(...self.docs.map(dim));
    case ShowDocTag.Lines:
      return lines(self.lines.map(dim));
    case ShowDocTag.Block:
      return block({
        ...self,
        prefix: self.prefix !== undefined ? dim(self.prefix) : undefined,
        entries: self.entries.map(dim),
      });
  }
}
```

## Key Decisions

### Decision: Plain interfaces with `const enum ShowDocTag` instead of classes

**Context:** `ShowDoc` nodes are allocated heavily during value formatting and never require structural equality (`Equatable`), hashing (`Hashable`), or a `TypeId`.
**Options Considered:**
1. Class-based variants (like `Datum`) — Pros: `instanceof` checks / Cons: class constructor overhead per AST node, unnecessary `Equatable`/`Hashable`/`TypeId` boilerplate.
2. Plain interfaces with `const enum ShowDocTag` (like `ExecutionStrategy` and `TraceElement`) — Pros: zero class overhead, named reusable interfaces, compile-time enum tag checking, full tsplus annotation support / Cons: no `instanceof` or built-in `Equatable`/`Hashable`.
**Decision:** Plain interfaces with `const enum ShowDocTag`.
**Rationale:** Matches repository lightweight-union patterns and keeps formatting allocation minimal.

### Decision: Keep `ShowDoc` under `packages/base/src/data/Showable/` instead of promoting to top-level `data/`

**Context:** `ShowDoc` is part of the `Showable` subsystem and is already re-exported through `Showable.ts`.
**Options Considered:**
1. Promote to `packages/base/src/data/ShowDoc/` and register `@@ global` in `packages/base/src/global.ts` — Pros: globally available without import / Cons: widens public global namespace unnecessarily and expands refactor scope.
2. Keep under `packages/base/src/data/Showable/ShowDoc/` with `ShowDoc.ts` barrel — Pros: smallest change; existing `include: ./Showable/*.ts` barrel rule automatically exports `ShowDoc.ts` once `doc.ts` is removed; `data.ts` already pulls in tsplus annotations via `export type {} from "./data/Showable.js"` / Cons: callers outside `Showable` continue importing `ShowDoc` from `@fncts/base/data/Showable`.
**Decision:** Keep under `packages/base/src/data/Showable/`.
**Rationale:** Scoped cleanly to `Showable` while reusing existing barrel and ambient type plumbing.

### Decision: Attach constructors through `@@ companion fncts.ShowDocOps`

**Context:** Existing callers use `ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.concat`, `ShowDoc.lines`, `ShowDoc.block`, and `ShowDoc.empty`.
**Options Considered:**
1. Keep an object literal `export const ShowDoc = { ... } as const` — Pros: no change / Cons: not idiomatic tsplus; not tree-shakeable per method.
2. Annotate the `ShowDoc` type alias with `@@ companion fncts.ShowDocOps` and each constructor with `@@ static fncts.ShowDocOps` — Pros: source-compatible constructor call sites, tree-shakeable, no separate companion interface or runtime object / Cons: requires ambient tsplus visibility.
**Decision:** Use `@@ type fncts.ShowDoc` and `@@ companion fncts.ShowDocOps` on the union type alias, with `@@ static fncts.ShowDocOps` constructors in `ShowDoc/constructors.ts`.
**Rationale:** Preserves constructor call-site compatibility while removing the separate companion declarations.

### Decision: Attach `render` via `@@ pipeable fncts.ShowDoc render` in `render.ts`

**Context:** `render` is currently a standalone two-argument function `render(doc, config)` called only by `show.ts`.
**Options Considered:**
1. Move `render` into `ShowDoc/api.ts` — Pros: all `ShowDoc` methods in one file / Cons: mixes layout engine (`groupColumns`, width calculations) with AST operations.
2. Keep `render` in `render.ts` and annotate it with `@@ pipeable fncts.ShowDoc render` — Pros: keeps `ShowDoc/api.ts` small and AST-focused; enables `doc.render(config)` and `render(config)(doc)` / Cons: breaking change to the rarely used 2-arg `render(doc, config)` signature.
**Decision:** Annotate `render` in `render.ts` as `@@ pipeable fncts.ShowDoc render`.
**Rationale:** Clean separation of concerns; only `show.ts` currently calls `render`.

### Decision: Move `dimDoc` into `ShowDoc/api.ts` as `dim` getter, add record-based `match`, and add fluent guards

**Context:** `dimDoc` was private to `formatter.ts`, and callers had no standard pattern-matching or narrowing helpers for `ShowDoc`.
**Options Considered:**
1. Leave `dimDoc` private in `formatter.ts` — Pros: fewer exports / Cons: not reusable on `ShowDoc` values.
2. Expose `dim` (`@@ getter fncts.ShowDoc dim`), `match` (`@@ pipeable fncts.ShowDoc match`), and `isText`/`isStyled`/`isConcat`/`isLines`/`isBlock` (`@@ fluent fncts.ShowDoc`) — Pros: idiomatic tsplus API matching `Datum/api.ts` and repository style; `render.ts` can use `doc.isStyled()` directly / Cons: small addition of surface area in `ShowDoc`.
**Decision:** Expose `dim`, `match`, and the five fluent guards.
**Rationale:** Completes the tsplus ergonomics for `ShowDoc` with minimal code.

## Compatibility Notes

- `render` changes from `render(doc, config)` to pipeable `render(config)(doc)` / `doc.render(config)`. Only `packages/base/src/data/Showable/show.ts` currently calls `render` directly.
- Direct subpath imports of `@fncts/base/data/Showable/doc` move to `@fncts/base/data/Showable/ShowDoc`. Only files inside `packages/base/src/data/Showable/` import that subpath.
- Existing repository callers importing `ShowDoc` from `@fncts/base/data/Showable` (`packages/base/src/collection/immutable/Vector/definition.ts`, `packages/query/src/Request.ts`) use constructors and need no changes.
- Enum-member `_tag` types are an additional source-breaking change. Custom formatters and `[Symbol.showable]()` implementations that return raw string-tagged objects must use constructors or `ShowDocTag` members, even if their public import path stays the same. Runtime tag strings and formatted output remain unchanged.

Migration example using the public import:

```ts
import { ShowDoc, ShowDocTag } from "@fncts/base/data/Showable";

// Before: no longer assignable to ShowDoc after this refactor.
const before: ShowDoc = { _tag: "Text", text: "custom" };

// After: prefer the constructor, or use the enum tag in a literal.
const viaConstructor: ShowDoc = ShowDoc.text("custom");
const viaEnum: ShowDoc = { _tag: ShowDocTag.Text, text: "custom" };
```

## Risks and Assumptions

- **Name collision risk:** `Text`, `Styled`, `Concat`, `Lines`, and `Block` are re-exported from `Showable.ts` via `ShowDoc.ts`. None of those names exist elsewhere in `packages/base/src/data/Showable/`, and `packages/base/src/data.ts` uses `export type {} from "./data/Showable.js"`, so they do not pollute `@fncts/base/data` value exports.
- **Ambient tsplus visibility assumption:** `packages/base/src/data.ts` already includes `export type {} from "./data/Showable.js"`. If a file inside `packages/base/src/data/Showable/` does not observe `@@ static`, `@@ fluent`, `@@ getter`, or `@@ pipeable` annotations without a direct import, it can import from `@fncts/base/data/Showable/ShowDoc` (or `ShowDoc/constructors`).

## Testing Strategy

Add a `suite("ShowDoc", ...)` block in `packages/base/test/data/showable.test.ts` testing:

- All static constructors (`ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.concat`, `ShowDoc.lines`, `ShowDoc.block`, `ShowDoc.empty`) and their `_tag`/fields.
- `doc.render(config)` and `render(config)(doc)` producing expected output with resolved config (via `resolveShowConfig`).
- `doc.dim` on `Text`, non-dim `Styled`, already-dim `Styled` (idempotence), `Concat`, `Lines`, and `Block` (with and without `prefix`, preserving metadata).
- `doc.match(cases)` dispatching to the right handler for each of the five variants with narrowed variant values.
- All five fluent guards (`isText`, `isStyled`, `isConcat`, `isLines`, `isBlock`) returning `true` only for their matching variant.
- An end-to-end prototype-styling regression test using `show` on an object with an own property and an inherited property. Use a custom `stylize` function that marks each string with its group, then assert that the inherited property's key, punctuation, and value all use `"dim"`, while the own property retains its normal styling. This test must fail if `formatProperty` stops applying `propDoc.dim`, even when the direct `doc.dim` tests still pass.

Validation commands from repository root:

```bash
pnpm build
pnpm build-pack && CI=1 pnpm --filter @fncts/base test run
CI=1 pnpm --filter @fncts/io --filter @fncts/schema test run
./node_modules/.bin/eslint packages/base/src/data/Showable.ts packages/base/src/data/Showable/ShowDoc.ts
```
