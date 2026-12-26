import type { ShowGroup } from "@fncts/base/data/Showable/styles";

/**
 * Discriminant tag enum for `ShowDoc` nodes.
 */
export const enum ShowDocTag {
  Text = "Text",
  Styled = "Styled",
  Concat = "Concat",
  Lines = "Lines",
  Block = "Block",
  Indent = "Indent",
}

/**
 * Unstyled literal text node.
 */
export interface Text {
  readonly _tag: ShowDocTag.Text;
  readonly text: string;
}

/**
 * Text node paired with a semantic `ShowGroup` for styling via `config.stylize`.
 */
export interface Styled {
  readonly _tag: ShowDocTag.Styled;
  readonly text: string;
  readonly group: ShowGroup;
}

/**
 * Inline concatenation of child `ShowDoc` nodes.
 */
export interface Concat {
  readonly _tag: ShowDocTag.Concat;
  readonly docs: ReadonlyArray<ShowDoc>;
}

/**
 * Explicit line-separated sequence of `ShowDoc` nodes joined with the current indentation.
 */
export interface Lines {
  readonly _tag: ShowDocTag.Lines;
  readonly lines: ReadonlyArray<ShowDoc>;
}

/**
 * Delimited container node supporting single-line collapsing, multiline indentation,
 * and optional column grouping during rendering.
 */
export interface Block {
  readonly _tag: ShowDocTag.Block;
  /** Optional header document rendered before `open`. */
  readonly prefix?: ShowDoc;
  /** Opening delimiter string (e.g. `"{"` or `"["`). */
  readonly open: string;
  /** Closing delimiter string (e.g. `"}"` or `"]"`). */
  readonly close: string;
  /** Entry documents rendered inside the delimiters. */
  readonly entries: ReadonlyArray<ShowDoc>;
  /** Separator placed between entries (defaults to `","`). */
  readonly separator?: string;
  /** Whether multiline entries may be arranged into aligned columns when `config.groupElements` is `true`. */
  readonly groupable?: boolean;
  /** Whether the final entry is a truncation trailer kept on its own last line in multiline mode. */
  readonly hasTrailer?: boolean;
}

/**
 * Delimiter-free indentation node rendering `doc` at `indent + spaces`.
 */
export interface Indent {
  readonly _tag: ShowDocTag.Indent;
  readonly spaces: number;
  readonly doc: ShowDoc;
}

/**
 * Declarative syntax tree produced by `Formatter`s and laid out by `render`.
 *
 * @@ type fncts.ShowDoc
 * @@ companion fncts.ShowDocOps
 */
export type ShowDoc = Text | Styled | Concat | Lines | Block | Indent;

/**
 * Type guard checking whether `self` is a `Text` node.
 *
 * @@ fluent fncts.ShowDoc isText
 */
export function isText(self: ShowDoc): self is Text {
  return self._tag === ShowDocTag.Text;
}

/**
 * Type guard checking whether `self` is a `Styled` node.
 *
 * @@ fluent fncts.ShowDoc isStyled
 */
export function isStyled(self: ShowDoc): self is Styled {
  return self._tag === ShowDocTag.Styled;
}

/**
 * Type guard checking whether `self` is a `Concat` node.
 *
 * @@ fluent fncts.ShowDoc isConcat
 */
export function isConcat(self: ShowDoc): self is Concat {
  return self._tag === ShowDocTag.Concat;
}

/**
 * Type guard checking whether `self` is a `Lines` node.
 *
 * @@ fluent fncts.ShowDoc isLines
 */
export function isLines(self: ShowDoc): self is Lines {
  return self._tag === ShowDocTag.Lines;
}

/**
 * Type guard checking whether `self` is a `Block` node.
 *
 * @@ fluent fncts.ShowDoc isBlock
 */
export function isBlock(self: ShowDoc): self is Block {
  return self._tag === ShowDocTag.Block;
}

/**
 * Type guard checking whether `self` is an `Indent` node.
 *
 * @@ fluent fncts.ShowDoc isIndent
 */
export function isIndent(self: ShowDoc): self is Indent {
  return self._tag === ShowDocTag.Indent;
}
