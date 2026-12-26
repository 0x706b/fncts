import type { Block, ShowDoc } from "@fncts/base/data/Showable/ShowDoc/definition";
import type { ShowGroup } from "@fncts/base/data/Showable/styles";

import { ShowDocTag } from "@fncts/base/data/Showable/ShowDoc/definition";

/**
 * @@ static fncts.ShowDocOps text
 */
export function text(text: string): ShowDoc {
  return { _tag: ShowDocTag.Text, text };
}

/**
 * @@ static fncts.ShowDocOps styled
 */
export function styled(text: string, group: ShowGroup): ShowDoc {
  return { _tag: ShowDocTag.Styled, text, group };
}

/**
 * @@ static fncts.ShowDocOps concat
 */
export function concat(...docs: ReadonlyArray<ShowDoc>): ShowDoc {
  return { _tag: ShowDocTag.Concat, docs };
}

/**
 * @@ static fncts.ShowDocOps lines
 */
export function lines(lines: ReadonlyArray<ShowDoc>): ShowDoc {
  return { _tag: ShowDocTag.Lines, lines };
}

/**
 * @@ static fncts.ShowDocOps block
 */
export function block(args: Omit<Block, "_tag">): ShowDoc {
  return { _tag: ShowDocTag.Block, ...args };
}

/**
 * @@ static fncts.ShowDocOps empty
 */
export const empty: ShowDoc = { _tag: ShowDocTag.Text, text: "" };
