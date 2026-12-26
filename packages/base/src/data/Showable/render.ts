import type { ShowConfig } from "@fncts/base/data/Showable/env";
import type { Block, ShowDoc } from "@fncts/base/data/Showable/ShowDoc";

import { ShowDocTag } from "@fncts/base/data/Showable/ShowDoc";
import { getStringWidth } from "@fncts/base/data/Showable/util";

/**
 * Renders a `ShowDoc` tree into a string according to `config`, handling single-line
 * collapsing, indentation, and multiline column grouping. ANSI escape sequences are
 * always stripped when measuring display widths.
 *
 * @@ pipeable fncts.ShowDoc render
 */
export function render(config: ShowConfig) {
  return (self: ShowDoc): string => {
    return renderDoc(self, config, config.indentationLevel, true);
  };
}

function renderDoc(doc: ShowDoc, config: ShowConfig, indent: number, atLineStart: boolean): string {
  switch (doc._tag) {
    case ShowDocTag.Text:
      return doc.text;
    case ShowDocTag.Styled:
      return config.stylize(doc.text, doc.group);
    case ShowDocTag.Concat: {
      let out       = "";
      let lineStart = atLineStart;
      for (let i = 0; i < doc.docs.length; i++) {
        const part = renderDoc(doc.docs[i]!, config, indent, lineStart);
        if (part.length > 0) {
          out      += part;
          lineStart = part.endsWith("\n");
        }
      }
      return out;
    }
    case ShowDocTag.Lines: {
      const joiner = `\n${" ".repeat(indent)}`;
      const parts  = new Array<string>(doc.lines.length);
      for (let i = 0; i < doc.lines.length; i++) {
        parts[i] = renderDoc(doc.lines[i]!, config, indent, i === 0 ? atLineStart : true);
      }
      return parts.join(joiner);
    }
    case ShowDocTag.Block:
      return renderBlock(doc, config, indent, atLineStart);
    case ShowDocTag.Indent: {
      const spaces = Math.max(0, doc.spaces);
      const body   = renderDoc(doc.doc, config, indent + spaces, atLineStart);
      return atLineStart ? `${" ".repeat(spaces)}${body}` : body;
    }
  }
}

function renderBlock(doc: Block, config: ShowConfig, indent: number, atLineStart: boolean): string {
  const prefix = doc.prefix !== undefined ? renderDoc(doc.prefix, config, indent, atLineStart) : "";
  const head   = prefix !== "" ? `${prefix} ` : "";
  if (doc.entries.length === 0) {
    return `${head}${doc.open}${doc.close}`;
  }
  const separator       = doc.separator ?? ",";
  const entryIndent     = indent + 2;
  const renderedEntries = new Array<string>(doc.entries.length);
  for (let i = 0; i < doc.entries.length; i++) {
    renderedEntries[i] = renderDoc(doc.entries[i]!, config, entryIndent, true);
  }

  const compactLevel = Number(config.compact);
  if (compactLevel >= 1 && !prefix.includes("\n") && hasNoNewlines(renderedEntries)) {
    const singleLine = `${head}${doc.open} ${renderedEntries.join(`${separator} `)} ${doc.close}`;
    if (indent + getStringWidth(singleLine, true) <= config.breakLength) {
      return singleLine;
    }
  }

  const hasTrailer                 = doc.hasTrailer === true && doc.entries.length > 0;
  const bodyCount                  = hasTrailer ? doc.entries.length - 1 : doc.entries.length;
  let lines: ReadonlyArray<string> = renderedEntries;

  if (config.groupElements && compactLevel >= 1 && doc.groupable === true && bodyCount > 6) {
    const bodyDocs       = doc.entries.slice(0, bodyCount);
    const bodyRendered   = renderedEntries.slice(0, bodyCount);
    const availableWidth = Math.max(0, config.breakLength - entryIndent);
    const grouped        = groupColumns(bodyDocs, bodyRendered, availableWidth, separator, compactLevel);
    if (grouped !== undefined) {
      if (hasTrailer) {
        lines = [...grouped, renderedEntries[renderedEntries.length - 1]!];
      } else {
        lines = grouped;
      }
    }
  }

  const outerIndent = " ".repeat(indent);
  const innerIndent = " ".repeat(entryIndent);
  return `${head}${doc.open}\n${innerIndent}${lines.join(`${separator}\n${innerIndent}`)}\n${outerIndent}${doc.close}`;
}

function hasNoNewlines(strings: ReadonlyArray<string>): boolean {
  for (let i = 0; i < strings.length; i++) {
    if (strings[i]!.includes("\n")) {
      return false;
    }
  }
  return true;
}

function isNumericDoc(doc: ShowDoc): boolean {
  return doc.isStyled() && (doc.group === "number" || doc.group === "bigint");
}

function groupColumns(
  bodyDocs: ReadonlyArray<ShowDoc>,
  bodyRendered: ReadonlyArray<string>,
  availableWidth: number,
  separator: string,
  compact: number,
): ReadonlyArray<string> | undefined {
  const count  = bodyRendered.length;
  const widths = new Array<number>(count);
  let maxWidth = 0;
  for (let i = 0; i < count; i++) {
    const w   = getStringWidth(bodyRendered[i]!, true);
    widths[i] = w;
    if (w > maxWidth) {
      maxWidth = w;
    }
  }

  const sep      = `${separator} `;
  const sepWidth = getStringWidth(sep, true);
  const colWidth = maxWidth + sepWidth;
  if (colWidth <= 0) {
    return undefined;
  }

  const maxColumns = Math.min(compact * 4, 15);
  const columns    = Math.min(Math.floor((availableWidth + sepWidth) / colWidth), maxColumns);
  if (columns <= 1) {
    return undefined;
  }

  const colMaxWidths = new Array<number>(columns);
  for (let c = 0; c < columns; c++) {
    let colMax = 0;
    for (let i = c; i < count; i += columns) {
      if (widths[i]! > colMax) {
        colMax = widths[i]!;
      }
    }
    colMaxWidths[c] = colMax;
  }

  let rightAlign = true;
  for (let i = 0; i < bodyDocs.length; i++) {
    if (!isNumericDoc(bodyDocs[i]!)) {
      rightAlign = false;
      break;
    }
  }

  const rows: Array<string> = [];
  for (let i = 0; i < count; i += columns) {
    const end = Math.min(i + columns, count);
    let row   = "";
    for (let k = i; k < end; k++) {
      const col         = k - i;
      const cell        = bodyRendered[k]!;
      const pad         = colMaxWidths[col]! - widths[k]!;
      const isLastInRow = k === end - 1;
      if (rightAlign) {
        row += `${" ".repeat(pad)}${cell}${isLastInRow ? "" : sep}`;
      } else {
        row += isLastInRow ? cell : `${cell}${sep}${" ".repeat(pad)}`;
      }
    }
    rows.push(row);
  }
  return rows;
}
