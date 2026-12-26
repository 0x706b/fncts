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

/**
 * @@ fluent fncts.ShowDoc isText
 */
export function isText(self: ShowDoc): self is Text {
  return self._tag === ShowDocTag.Text;
}

/**
 * @@ fluent fncts.ShowDoc isStyled
 */
export function isStyled(self: ShowDoc): self is Styled {
  return self._tag === ShowDocTag.Styled;
}

/**
 * @@ fluent fncts.ShowDoc isConcat
 */
export function isConcat(self: ShowDoc): self is Concat {
  return self._tag === ShowDocTag.Concat;
}

/**
 * @@ fluent fncts.ShowDoc isLines
 */
export function isLines(self: ShowDoc): self is Lines {
  return self._tag === ShowDocTag.Lines;
}

/**
 * @@ fluent fncts.ShowDoc isBlock
 */
export function isBlock(self: ShowDoc): self is Block {
  return self._tag === ShowDocTag.Block;
}
