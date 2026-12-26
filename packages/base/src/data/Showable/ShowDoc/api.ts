import type { Block, Concat, Indent, Lines, ShowDoc, Styled, Text } from "@fncts/base/data/Showable/ShowDoc/definition";

import { block, concat, indent, lines, styled } from "@fncts/base/data/Showable/ShowDoc/constructors";
import { ShowDocTag } from "@fncts/base/data/Showable/ShowDoc/definition";

/**
 * Recursively restyles a `ShowDoc` tree using the `"dim"` `ShowGroup`.
 *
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
    case ShowDocTag.Indent:
      return indent(dim(self.doc), self.spaces);
  }
}

/**
 * Pattern-matches on a `ShowDoc` node by its `_tag`.
 *
 * @@ pipeable fncts.ShowDoc match
 */
export function match<A, B, C, D, E, F>(cases: {
  Text: (doc: Text) => A;
  Styled: (doc: Styled) => B;
  Concat: (doc: Concat) => C;
  Lines: (doc: Lines) => D;
  Block: (doc: Block) => E;
  Indent: (doc: Indent) => F;
}) {
  return (self: ShowDoc): A | B | C | D | E | F => {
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
      case ShowDocTag.Indent:
        return cases.Indent(self);
    }
  };
}
