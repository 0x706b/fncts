# Tasks: ShowDoc tsplus refactor

Status: Approved design. Ready for implementation.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

## 1. Create `ShowDoc` tsplus module

- [x] 1.1 Create `packages/base/src/data/Showable/ShowDoc/definition.ts`
  - Define `export const enum ShowDocTag` with `Text`, `Styled`, `Concat`, `Lines`, and `Block`.
  - Define named variant interfaces `Text`, `Styled`, `Concat`, `Lines`, and `Block` matching existing `doc.ts` fields.
  - Define `export type ShowDoc = Text | Styled | Concat | Lines | Block` with both `@@ type fncts.ShowDoc` and `@@ companion fncts.ShowDocOps` in the same JSDoc comment. Do not add a separate companion interface or runtime `ShowDoc` object.
  - Define fluent type guards `isText`, `isStyled`, `isConcat`, `isLines`, and `isBlock`, each annotated `@@ fluent fncts.ShowDoc <name>`.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R3.1, R3.2, R3.3_

- [x] 1.2 Create `packages/base/src/data/Showable/ShowDoc/constructors.ts`
  - Implement and export `text`, `styled`, `concat`, `lines`, `block` (parameter `Omit<Block, "_tag">`), and `empty` (`{ _tag: ShowDocTag.Text, text: "" }`), each annotated `@@ static fncts.ShowDocOps <name>`.
  - Import `type Block`, `type ShowDoc`, and `ShowDocTag` from `@fncts/base/data/Showable/ShowDoc/definition` and `type ShowGroup` from `@fncts/base/data/Showable/styles`.
  - _Requirements: R2.1, R2.2, R2.3, R2.4_

- [x] 1.3 Create `packages/base/src/data/Showable/ShowDoc/api.ts`
  - Implement and export `dim` annotated `@@ getter fncts.ShowDoc dim` to recursively dim `Text`, `Styled` (preserving existing `"dim"` nodes), `Concat`, `Lines`, and `Block` (dimming `prefix` when present and `entries`, preserving other metadata).
  - Implement and export `match` annotated `@@ pipeable fncts.ShowDoc match` accepting `{ Text, Styled, Concat, Lines, Block }` handlers receiving the narrowed variant node.
  - Switch on `ShowDocTag` members and import constructors directly from `@fncts/base/data/Showable/ShowDoc/constructors`.
  - _Requirements: R4.1, R4.2, R4.3, R4.4_

- [x] 1.4 Create `packages/base/src/data/Showable/ShowDoc.ts` barrel
  - Add `// codegen:start { preset: barrel, include: ./ShowDoc/*.ts }` exporting `./ShowDoc/api.js`, `./ShowDoc/constructors.js`, and `./ShowDoc/definition.js`.
  - _Requirements: R6.1_

## 2. Replace `doc.ts` and update barrel exports

- [x] 2.1 Remove `packages/base/src/data/Showable/doc.ts` and update `packages/base/src/data/Showable.ts`
  - Delete `packages/base/src/data/Showable/doc.ts`.
  - Replace `./Showable/doc.js` with `./Showable/ShowDoc.js` in `packages/base/src/data/Showable.ts` matching barrel codegen order.
  - _Requirements: R6.2, R6.4, R6.5_

## 3. Update renderer and internal callers

- [x] 3.1 Update `packages/base/src/data/Showable/render.ts`
  - Import `type { Block, ShowDoc }` and `{ ShowDocTag }` from `@fncts/base/data/Showable/ShowDoc`.
  - Convert `render` to `/** @@ pipeable fncts.ShowDoc render */ export function render(config: ShowConfig) { return (self: ShowDoc): string => ... }`.
  - Switch on `ShowDocTag` members in `renderDoc`, type `renderBlock`'s `doc` parameter as `Block`, and replace `doc._tag === "Styled"` with `doc.isStyled()` in `isNumericDoc`.
  - _Requirements: R5.1, R5.2, R5.4, R6.3_

- [x] 3.2 Update `packages/base/src/data/Showable/show.ts`
  - Remove the standalone `render` import.
  - Call `formatValue(value).provideEnvironment(env).unsafeRunStateResult(initialShowState).render(config)`.
  - _Requirements: R5.3, R5.4_

- [x] 3.3 Update `packages/base/src/data/Showable/formatter.ts`
  - Change the `ShowDoc` import path from `@fncts/base/data/Showable/doc` to `@fncts/base/data/Showable/ShowDoc`.
  - Delete the private `dimDoc` helper and replace `dimDoc(propDoc)` with `propDoc.dim`.
  - _Requirements: R4.5, R6.3_

- [x] 3.4 Update remaining subpath imports inside `packages/base/src/data/Showable/`
  - Update import path from `@fncts/base/data/Showable/doc` to `@fncts/base/data/Showable/ShowDoc` in:
    - `packages/base/src/data/Showable/context.ts`
    - `packages/base/src/data/Showable/formatters/primitives.ts`
    - `packages/base/src/data/Showable/formatters/showable.ts`
    - `packages/base/src/data/Showable/formatters/array.ts`
    - `packages/base/src/data/Showable/formatters/collections.ts`
    - `packages/base/src/data/Showable/formatters/binary.ts`
    - `packages/base/src/data/Showable/formatters/builtins.ts`
    - `packages/base/src/data/Showable/formatters/object.ts`
  - _Requirements: R6.3_

## 4. Tests and validation

- [x] 4.1 Add `ShowDoc` unit test suite to `packages/base/test/data/showable.test.ts`
  - Test static constructors: `ShowDoc.text`, `ShowDoc.styled`, `ShowDoc.concat`, `ShowDoc.lines`, `ShowDoc.block`, `ShowDoc.empty`.
  - Test `doc.render(config)` (and pipeable `render(config)(doc)`).
  - Test `doc.dim` on `Text`, non-dim `Styled`, already-dim `Styled`, `Concat`, `Lines`, and `Block` (with and without `prefix`).
  - Test `doc.match(cases)` for all five variants.
  - Test fluent guards `isText`, `isStyled`, `isConcat`, `isLines`, and `isBlock` on matching and non-matching variants.
  - Add an end-to-end `show` regression test with an own property and an inherited property, using a group-sensitive custom `stylize` function. Assert that the inherited property's key, punctuation, and value all use `"dim"`, while the own property retains its normal styling; the test must fail if `formatProperty` stops applying `propDoc.dim`.
  - _Requirements: R7.1, R7.6_

- [x] 4.2 Run build, test, and lint validation
  - Run `pnpm build`.
  - Run `pnpm build-pack && CI=1 pnpm --filter @fncts/base test run`.
  - Run `CI=1 pnpm --filter @fncts/io --filter @fncts/schema test run`.
  - Run `./node_modules/.bin/eslint packages/base/src/data/Showable.ts packages/base/src/data/Showable/ShowDoc.ts`.
  - _Requirements: R7.2, R7.3, R7.4, R7.5_
