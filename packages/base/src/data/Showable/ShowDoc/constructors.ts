import type { Block, ShowDoc } from "@fncts/base/data/Showable/ShowDoc/definition";
import type { ShowGroup } from "@fncts/base/data/Showable/styles";

import { ShowDocTag } from "@fncts/base/data/Showable/ShowDoc/definition";

/**
 * Creates a plain unstyled `Text` node.
 *
 * @@ static fncts.ShowDocOps text
 */
export function text(text: string): ShowDoc {
  return { _tag: ShowDocTag.Text, text };
}

/**
 * Creates a `Styled` node associated with a semantic `ShowGroup`.
 *
 * @@ static fncts.ShowDocOps styled
 */
export function styled(text: string, group: ShowGroup): ShowDoc {
  return { _tag: ShowDocTag.Styled, text, group };
}

/**
 * Creates a `Concat` node joining multiple `ShowDoc` nodes inline.
 *
 * @@ static fncts.ShowDocOps concat
 */
export function concat(...docs: ReadonlyArray<ShowDoc>): ShowDoc {
  return { _tag: ShowDocTag.Concat, docs };
}

/**
 * Creates a `Lines` node separating child `ShowDoc` nodes with newlines at the current indentation.
 *
 * @@ static fncts.ShowDocOps lines
 */
export function lines(lines: ReadonlyArray<ShowDoc>): ShowDoc {
  return { _tag: ShowDocTag.Lines, lines };
}

/**
 * Creates a delimited `Block` node.
 *
 * @@ static fncts.ShowDocOps block
 */
export function block(args: Omit<Block, "_tag">): ShowDoc {
  return { _tag: ShowDocTag.Block, ...args };
}

/**
 * Creates a delimiter-free `Indent` node increasing indentation by `spaces` (defaults to `2`).
 *
 * @@ static fncts.ShowDocOps indent
 */
export function indent(doc: ShowDoc, spaces = 2): ShowDoc {
  return { _tag: ShowDocTag.Indent, spaces, doc };
}

/**
 * Empty `Text` node (`""`).
 *
 * @@ static fncts.ShowDocOps empty
 */
export const empty: ShowDoc = { _tag: ShowDocTag.Text, text: "" };
