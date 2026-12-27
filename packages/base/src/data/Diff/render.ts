import type {
  DiffResult,
  LineDiffOp,
  RecordDiff,
  RecordDiffEntry,
  SequenceDiff,
  SequenceDiffOp,
  SetDiff,
} from "./DiffResult/definition.js";
import type { ShowComputation, ShowState } from "@fncts/base/data/Showable/env";

import { withConfig } from "@fncts/base/data/Showable/env";
import { formatPropertyKey, formatValue } from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { escapeFn, pluralize, strEscapeSequencesReplacerSingle } from "@fncts/base/data/Showable/util";

export interface DiffRenderOptions {
  readonly contextLines?: number;
}

function visibleRows<A extends object>(
  rows: ReadonlyArray<A>,
  isUnchanged: (row: A) => boolean,
  unit: "line" | "item" | "entry",
  context: number,
  limit: number,
): Array<A | string> {
  const length = rows.length;
  const visible: Array<{ row: A | string; distance: number }> = [];
  const noun = (count: number) => (unit === "entry" && count > 1 ? "entries" : `${unit}${pluralize(count)}`);
  for (let i = 0; i < length;) {
    if (!isUnchanged(rows[i]!)) {
      visible.push({ row: rows[i++]!, distance: 0 });
      continue;
    }
    const start = i;
    while (i < length && isUnchanged(rows[i]!)) {
      i++;
    }
    const left  = start > 0 ? start + context : start;
    const right = i < length ? i - context : i;
    for (let j = start; j < i; j++) {
      if ((start > 0 || i < length) && j === left && right > left) {
        const count = right - left;
        visible.push({ row: `... ${count} unchanged ${noun(count)} ...`, distance: Infinity });
        j = right - 1;
        continue;
      }
      const distance = Math.min(start > 0 ? j - start + 1 : Infinity, i < length ? i - j : Infinity);
      visible.push({ row: rows[j]!, distance });
    }
  }
  if (visible.length <= limit) {
    return visible.map(({ row }) => row);
  }

  // Stable ordering breaks ties between changes, then between equally close context rows.
  const selected = new Set([...visible].sort((a, b) => a.distance - b.distance).slice(0, limit));
  const hidden   = visible.length - selected.size;
  const result   = visible.filter((item) => selected.has(item)).map(({ row }) => row);
  result.push(`... ${hidden} more ${noun(hidden)}`);
  return result;
}

function marker(tag: "Remove" | "Add" | "Keep"): ShowDoc {
  switch (tag) {
    case "Remove":
      return ShowDoc.styled("- ", "success");
    case "Add":
      return ShowDoc.styled("+ ", "error");
    case "Keep":
      return ShowDoc.text("  ");
  }
}

function replacement(expected: unknown, actual: unknown, key: ShowDoc): ShowComputation {
  return formatValue(expected).crossWith(formatValue(actual), (before, after) =>
    ShowDoc.lines([ShowDoc.concat(marker("Remove"), key, before), ShowDoc.concat(marker("Add"), key, after)]),
  );
}

function renderOp(op: SequenceDiffOp, key: ShowDoc, options?: DiffRenderOptions): ShowComputation {
  switch (op._tag) {
    case "Keep":
    case "Remove":
    case "Add":
      return formatValue(op.value).map((value) => ShowDoc.concat(marker(op._tag), key, value));
    case "Change":
      if (op.diff.isDifferent()) {
        return replacement(op.diff.expected, op.diff.actual, key);
      }
      return renderDiffResult(op.diff, options).map((doc) => ShowDoc.concat(marker("Keep"), key, doc));
  }
}

function renderLine(row: LineDiffOp, escapeBackslashes?: boolean): ShowComputation {
  const pattern = escapeBackslashes === false ? /[\x00-\x1f\x7f-\x9f]/g : strEscapeSequencesReplacerSingle;
  const text    = row.line.replace(pattern, escapeFn);
  switch (row._tag) {
    case "Keep":
      return Pure.succeedNow(ShowDoc.concat(marker("Keep"), ShowDoc.text(text)));
    case "Remove":
      return Pure.succeedNow(ShowDoc.concat(marker("Remove"), ShowDoc.styled(text, "success")));
    case "Add":
      return Pure.succeedNow(ShowDoc.concat(marker("Add"), ShowDoc.styled(text, "error")));
  }
}

function renderRecordEntry(entry: RecordDiffEntry, options?: DiffRenderOptions): ShowComputation {
  const key = entry.keyKind === "value" ? formatValue(entry.key) : Pure.succeedNow(formatPropertyKey(entry.key));
  return key.flatMap((doc) => renderOp(entry.op, ShowDoc.concat(doc, ShowDoc.text(": ")), options));
}

function renderRows<A extends object>(
  rows: ReadonlyArray<A | string>,
  renderItem: (row: A) => ShowComputation,
): ShowComputation {
  return rows
    .traverse((row) => (typeof row === "string" ? Pure.succeedNow(ShowDoc.styled(row, "dim")) : renderItem(row)))
    .map((docs) => ShowDoc.lines(docs));
}

/** @@ pipeable fncts.DiffResult render */
export function render(options?: DiffRenderOptions) {
  return (self: DiffResult): ShowComputation => renderDiffResult(self, options);
}

export function renderDiffResult(result: DiffResult, options?: DiffRenderOptions): ShowComputation {
  return result.match({
    Identical: (diff) => formatValue(diff.value),
    Different: (diff) => replacement(diff.expected, diff.actual, ShowDoc.empty),
    Lines: (diff) =>
      withConfig((config) => {
        const context = Math.max(0, Math.floor(options?.contextLines ?? 3));
        const limit   = Math.max(0, config.maxArrayLength);
        const visible = visibleRows(diff.ops, (row) => row._tag === "Keep", "line", context, limit);
        return renderRows(visible, (row) => renderLine(row, diff.escapeBackslashes));
      }),
    Sequence: (diff) =>
      renderContainer({
        diff,
        defaultLabel: "Array",
        rows: diff.ops,
        isUnchanged: (op) => op._tag === "Keep",
        unit: "item",
        renderItem: (op) => renderOp(op, ShowDoc.empty, options),
        options,
      }),
    Record: (diff) =>
      renderContainer({
        diff,
        defaultLabel: "Object",
        rows: diff.entries,
        isUnchanged: (entry) => entry.op._tag === "Keep",
        unit: "entry",
        renderItem: (entry) => renderRecordEntry(entry, options),
        options,
      }),
    Set: (diff) =>
      renderContainer({
        diff,
        defaultLabel: "Set",
        rows: diff.ops,
        isUnchanged: (op) => op._tag === "Keep",
        unit: "item",
        renderItem: (op) => renderOp(op, ShowDoc.empty, options),
        options,
      }),
  });
}

interface RenderContainerParams<A extends object> {
  readonly diff: SequenceDiff | RecordDiff | SetDiff;
  readonly defaultLabel: string;
  readonly rows: ReadonlyArray<A>;
  readonly isUnchanged: (row: A) => boolean;
  readonly unit: "item" | "entry";
  readonly renderItem: (row: A) => ShowComputation;
  readonly options?: DiffRenderOptions;
}

function renderContainer<A extends object>({
  diff,
  defaultLabel,
  rows,
  isUnchanged,
  unit,
  renderItem,
  options,
}: RenderContainerParams<A>): ShowComputation {
  return withConfig((config) => {
    const context = Math.max(0, Math.floor(options?.contextLines ?? 3));
    const limit   = Math.max(0, config.maxArrayLength);
    return Pure.getsPure((state: ShowState) => {
      if (state.depth > config.depth) {
        return Pure.succeedNow(ShowDoc.styled(`[${diff.label ?? defaultLabel}]`, "special"));
      }
      const visible = visibleRows(rows, isUnchanged, unit, context, limit);
      const open    = diff.label ? `${diff.label} ${diff.open}` : diff.open;
      return Pure.put<ShowState>({ ...state, depth: state.depth + 1 })
        .zipRight(renderRows(visible, renderItem))
        .map((body) => ShowDoc.lines([ShowDoc.text(open), ShowDoc.indent(body), ShowDoc.text(diff.close)]))
        .zipLeft(Pure.update((s: ShowState) => ({ ...s, depth: state.depth })));
    });
  });
}
