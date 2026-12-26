# Requirements: ShowDoc tsplus refactor

Status: Approved design. Ready for implementation.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).

## Goal and scope

Convert `ShowDoc` from a plain TypeScript anonymous union and object literal (`packages/base/src/data/Showable/doc.ts`) into an idiomatic tsplus data module under `packages/base/src/data/Showable/ShowDoc/`, with an adjacent barrel file `packages/base/src/data/Showable/ShowDoc.ts`. Preserve existing runtime formatting behavior while exposing tsplus static constructors, extension methods, getters, fluent type guards, and pattern matching on `ShowDoc`.

In scope:

- `ShowDoc` type definition with `@@ type` and `@@ companion` annotations, `const enum ShowDocTag`, named variant interfaces (`Text`, `Styled`, `Concat`, `Lines`, `Block`), and fluent type guards in `packages/base/src/data/Showable/ShowDoc/definition.ts`.
- Static constructors (`text`, `styled`, `concat`, `lines`, `block`, `empty`) in `packages/base/src/data/Showable/ShowDoc/constructors.ts`.
- `ShowDoc` operations (`dim` getter and `match` pipeable helper) in `packages/base/src/data/Showable/ShowDoc/api.ts`.
- Barrel file `packages/base/src/data/Showable/ShowDoc.ts` and removal of `packages/base/src/data/Showable/doc.ts`.
- Layout renderer integration in `packages/base/src/data/Showable/render.ts` (`render` as `@@ pipeable fncts.ShowDoc render`).
- Internal caller updates in `packages/base/src/data/Showable/` (`Showable.ts`, `show.ts`, `formatter.ts`, `context.ts`, and `formatters/*.ts`).
- `ShowDoc` unit tests in `packages/base/test/data/showable.test.ts`.

Out of scope:

- Converting `ShowDoc` variants to classes or adding `Equatable`, `Hashable`, or `ShowDocTypeId`.
- Promoting `ShowDoc` to `packages/base/src/data/ShowDoc` or registering `ShowDoc` as `@@ global` in `packages/base/src/global.ts`.
- Refactoring `Formatter`, `ShowConfig`, `ShowState`, or `ShowComputation` to tsplus style.
- Changing any layout, wrapping, column-grouping, or ANSI-styling output produced by `show` or `createShow`.

## Terms and users

- A **library consumer** constructs `ShowDoc` values (for example inside `[Symbol.showable]()` or a custom `Formatter`) and inspects, transforms, or renders them using tsplus methods.
- A **package maintainer** maintains `Showable`, its layout renderer, internal formatters, barrel files, and test suite.
- **`ShowDoc`** is the tagged interface-union AST representing structured formatted output (`Text`, `Styled`, `Concat`, `Lines`, `Block`).
- **`@@ companion fncts.ShowDocOps`** registers the `ShowDoc` type alias as the tsplus companion for static constructors, without a separate companion interface or runtime object.
- **`ShowDocTag`** is the `const enum` defining the discriminant tags for `ShowDoc` variants.

## Compatibility

This refactor preserves runtime formatting, not all source compatibility. Enum-member `_tag` types no longer accept raw string-tagged objects such as `const doc: ShowDoc = { _tag: "Text", text: "custom" };`. Custom formatters and `[Symbol.showable]()` implementations must migrate those objects to constructors such as `ShowDoc.text("custom")` or use enum tags such as `{ _tag: ShowDocTag.Text, text: "custom" }`. Calls that already construct every document node with `ShowDoc.*` remain source-compatible.

The old `@fncts/base/data/Showable/doc` import path and two-argument `render(doc, config)` signature also change as described in the design's compatibility notes.

## R1. Named variant interfaces, tag enum, and tsplus type annotations

As a library consumer or package maintainer, I want `ShowDoc` modeled with a `const enum ShowDocTag` and named variant interfaces annotated for tsplus so that variant types are reusable and discriminated-union narrowing works cleanly across the codebase.

### Acceptance criteria

1. WHEN `ShowDoc` is defined in `packages/base/src/data/Showable/ShowDoc/definition.ts`, THEN the module SHALL export a `const enum ShowDocTag` with members `Text = "Text"`, `Styled = "Styled"`, `Concat = "Concat"`, `Lines = "Lines"`, and `Block = "Block"`.
2. WHEN defining `ShowDoc` variants, THEN the module SHALL export named interfaces `Text`, `Styled`, `Concat`, `Lines`, and `Block`, each with a `readonly _tag` field typed to its corresponding `ShowDocTag` member and preserving all existing fields (`text`, `group`, `docs`, `lines`, `prefix?`, `open`, `close`, `entries`, `separator?`, `groupable?`, `hasTrailer?`).
3. WHEN registering `ShowDoc` with tsplus, THEN the module SHALL annotate `export type ShowDoc = Text | Styled | Concat | Lines | Block` with both `@@ type fncts.ShowDoc` and `@@ companion fncts.ShowDocOps` in the same JSDoc comment, without a separate companion interface or runtime `ShowDoc` object.
4. WHEN using `ShowDoc` at runtime, THEN variants SHALL remain plain object literals rather than class instances, with no `Equatable`, `Hashable`, or `ShowDocTypeId` added.

## R2. Static constructors via `@@ static fncts.ShowDocOps`

As a library consumer, I want to construct `ShowDoc` nodes using `ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.concat`, `ShowDoc.lines`, `ShowDoc.block`, and `ShowDoc.empty` so that constructor-only call sites remain source-compatible and constructors remain tree-shakeable.

### Acceptance criteria

1. WHEN a caller invokes `ShowDoc.text(text)`, `ShowDoc.styled(text, group)`, `ShowDoc.concat(...docs)`, `ShowDoc.lines(lines)`, or `ShowDoc.block(args)`, THEN the system SHALL construct the corresponding plain object literal with `_tag` set to the matching `ShowDocTag` member.
2. WHEN a caller accesses `ShowDoc.empty`, THEN the system SHALL return a `Text` node with `{ _tag: ShowDocTag.Text, text: "" }`.
3. WHEN defining `text`, `styled`, `concat`, `lines`, `block`, and `empty` in `packages/base/src/data/Showable/ShowDoc/constructors.ts`, THEN each export SHALL be annotated with `@@ static fncts.ShowDocOps <name>`.
4. WHEN `ShowDoc.block(args)` is typed, THEN its parameter SHALL be `Omit<Block, "_tag">`.

## R3. Fluent type guards

As a library consumer or package maintainer, I want fluent type guard methods on `ShowDoc` so that I can narrow document variants without writing manual `_tag` comparisons.

### Acceptance criteria

1. WHEN a caller invokes `doc.isText()`, `doc.isStyled()`, `doc.isConcat()`, `doc.isLines()`, or `doc.isBlock()`, THEN the system SHALL return `true` if and only if `doc._tag` matches the corresponding `ShowDocTag` member.
2. WHEN a guard returns `true`, THEN TypeScript SHALL narrow `doc` to `Text`, `Styled`, `Concat`, `Lines`, or `Block` respectively.
3. WHEN defining `isText`, `isStyled`, `isConcat`, `isLines`, and `isBlock` in `packages/base/src/data/Showable/ShowDoc/definition.ts`, THEN each function SHALL be annotated with `@@ fluent fncts.ShowDoc <name>`.

## R4. Pipeable pattern matching and `dim` getter

As a library consumer or package maintainer, I want `doc.match(cases)` and `doc.dim` directly on `ShowDoc` so that AST transformations and variant dispatch follow repository tsplus conventions.

### Acceptance criteria

1. WHEN a caller invokes `doc.match(cases)` or `match(cases)(doc)` with a record containing handlers `{ Text, Styled, Concat, Lines, Block }`, THEN the system SHALL invoke only the handler matching `doc._tag`, passing the narrowed variant node (`Text`, `Styled`, `Concat`, `Lines`, or `Block`), and return its result.
2. WHEN defining `match` in `packages/base/src/data/Showable/ShowDoc/api.ts`, THEN it SHALL be annotated with `@@ pipeable fncts.ShowDoc match`.
3. WHEN a caller reads `doc.dim`, THEN the system SHALL recursively dim the document tree:
   - `Text` becomes `Styled` with group `"dim"` and the same `text`.
   - `Styled` remains unchanged if `group === "dim"`, otherwise becomes `Styled` with group `"dim"` and the same `text`.
   - `Concat` recursively dims every item in `docs`.
   - `Lines` recursively dims every item in `lines`.
   - `Block` preserves all metadata fields (`open`, `close`, `separator`, `groupable`, `hasTrailer`), recursively dims `prefix` when defined, and recursively dims every item in `entries`.
4. WHEN defining `dim` in `packages/base/src/data/Showable/ShowDoc/api.ts`, THEN it SHALL be annotated with `@@ getter fncts.ShowDoc dim`.
5. WHEN `packages/base/src/data/Showable/formatter.ts` formats a prototype property (`options?.isProto === true`), THEN it SHALL use `propDoc.dim` and the private `dimDoc` helper SHALL be removed.

## R5. Pipeable `render` integration

As a library consumer or package maintainer, I want `doc.render(config)` and `render(config)(doc)` attached directly to `ShowDoc` while keeping the layout engine in `render.ts` so that `ShowDoc/api.ts` stays focused on AST operations.

### Acceptance criteria

1. WHEN defining `render` in `packages/base/src/data/Showable/render.ts`, THEN it SHALL have signature `render(config: ShowConfig): (self: ShowDoc) => string` and be annotated with `@@ pipeable fncts.ShowDoc render`.
2. WHEN `render.ts` inspects `ShowDoc` variants, THEN `renderDoc` SHALL switch on `ShowDocTag` members instead of raw string literals, `renderBlock` SHALL type its `doc` parameter as `Block`, and `isNumericDoc` SHALL use `doc.isStyled()`.
3. WHEN `packages/base/src/data/Showable/show.ts` renders the formatted document, THEN it SHALL call `.render(config)` on the resulting `ShowDoc`.
4. WHEN formatting any value via `show` or `createShow`, THEN all layout, wrapping, column-grouping, and ANSI-styling outputs SHALL remain identical to before this refactor.

## R6. Barrel exports and internal caller migration

As a package maintainer, I want `Showable.ts` and all internal imports updated consistently with repository barrel conventions so that consumers see the refactored `ShowDoc` module without broken paths.

### Acceptance criteria

1. WHEN `packages/base/src/data/Showable/ShowDoc.ts` is created, THEN it SHALL use `// codegen:start { preset: barrel, include: ./ShowDoc/*.ts }` and export `api.js`, `constructors.js`, and `definition.js`.
2. WHEN `packages/base/src/data/Showable/doc.ts` is removed, THEN `packages/base/src/data/Showable.ts` SHALL re-export `./Showable/ShowDoc.js` via its existing `// codegen:start { preset: barrel, include: ./Showable/*.ts }` comment.
3. WHEN updating internal imports inside `packages/base/src/data/Showable/`, THEN `render.ts`, `formatter.ts`, `context.ts`, and all 7 files in `formatters/` (`primitives.ts`, `showable.ts`, `array.ts`, `collections.ts`, `binary.ts`, `builtins.ts`, `object.ts`) SHALL import from `@fncts/base/data/Showable/ShowDoc` instead of `@fncts/base/data/Showable/doc`.
4. WHEN compiling external callers importing `ShowDoc` from `@fncts/base/data/Showable` (`packages/base/src/collection/immutable/Vector/definition.ts`, `packages/query/src/Request.ts`), THEN they SHALL compile without requiring code changes.
5. WHEN `ShowDoc` is exported via `Showable.ts`, THEN `packages/base/src/data.ts` SHALL continue to bring tsplus annotations into ambient scope through its existing `export type {} from "./data/Showable.js"` entry without exporting `Text`, `Styled`, `Concat`, `Lines`, or `Block` as runtime value exports from `@fncts/base/data`.

## R7. Verification and regression safety

As a package maintainer, I want unit tests for the new `ShowDoc` API and a green build, lint, and test run so that the refactor is proven safe before merge.

### Acceptance criteria

1. WHEN running `packages/base/test/data/showable.test.ts`, THEN a `ShowDoc` test suite SHALL cover all static constructors (`text`, `styled`, `concat`, `lines`, `block`, `empty`), `doc.render(config)`, `doc.dim` (including nested `Concat`, `Lines`, and `Block`, plus already-dimmed `Styled`), `doc.match(cases)`, and all five fluent guards (`isText`, `isStyled`, `isConcat`, `isLines`, `isBlock`).
2. WHEN running `pnpm build`, THEN all workspace packages SHALL type-check and build without errors.
3. WHEN running `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`, THEN all `@fncts/base` tests SHALL pass with zero regressions.
4. WHEN running `CI=1 pnpm --filter @fncts/io --filter @fncts/schema test run`, THEN all `@fncts/io` and `@fncts/schema` tests SHALL pass with zero regressions.
5. WHEN running `./node_modules/.bin/eslint packages/base/src/data/Showable.ts packages/base/src/data/Showable/ShowDoc.ts`, THEN both barrel files SHALL pass lint cleanly.
6. WHEN testing prototype-property formatting, THEN an end-to-end `show` test SHALL use an object with an own property and an inherited property plus a group-sensitive custom `stylize` function, and SHALL verify that the inherited property's key, punctuation, and value use the `"dim"` group while the own property retains its normal styling.
