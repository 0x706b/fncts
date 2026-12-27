import type { DiffResult } from "@fncts/base/data/Diff";
import type { ShowComputation } from "@fncts/base/data/Showable";

import { compareLines, Diff, DiffResultTag, renderDiffResult, runDiffComputation } from "@fncts/base/data/Diff";
import { createShow, formatValue, ShowDoc, stylizeNoColor, withConfig } from "@fncts/base/data/Showable";

export const LONG_STRING_DIFF_THRESHOLD = 80;

export interface EqualityDiffOptions {
  readonly showDiff?: boolean;
  readonly diffContextLines?: number;
}

export function isCompactPrimitive(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint" ||
    typeof value === "symbol" ||
    (typeof value === "string" && !value.includes("\n") && value.length <= LONG_STRING_DIFF_THRESHOLD)
  );
}

function blocks(expected: unknown, actual: unknown, isNegated: boolean, note?: string): ShowComputation {
  return formatValue(expected).zipWith(formatValue(actual), (expectedDoc, actualDoc) => {
    const lines = [
      ShowDoc.styled(isNegated ? "Expected not:" : "Expected:", "success"),
      ShowDoc.indent(expectedDoc, 2),
      ShowDoc.styled("Actual:", "error"),
      ShowDoc.indent(actualDoc, 2),
    ];
    if (note) {
      lines.push(ShowDoc.styled(note, "dim"));
    }
    return ShowDoc.lines(lines);
  });
}

function unified(result: DiffResult, contextLines?: number): ShowComputation {
  return renderDiffResult(result, { contextLines }).map((doc) =>
    ShowDoc.lines([
      ShowDoc.styled("- Expected", "success"),
      ShowDoc.styled("+ Actual", "error"),
      ShowDoc.indent(doc, 2),
    ]),
  );
}

export function formatEqualityAssertion(
  expected: unknown,
  actual: unknown,
  isNegated: boolean,
  diff: Diff<any> | undefined,
  options?: EqualityDiffOptions,
): ShowComputation {
  if (isNegated || options?.showDiff === false) {
    return blocks(expected, actual, isNegated);
  }

  return withConfig((config) => {
    const result  = (diff ?? Diff.unknown).run(expected, actual);
    const changed = result.hasChanges;
    const compact = isCompactPrimitive(expected) && isCompactPrimitive(actual);
    const context = options?.diffContextLines;
    if (changed && result._tag !== DiffResultTag.Different) {
      return compact ? blocks(expected, actual, false) : unified(result, context);
    }
    if (changed && typeof expected === "string" && typeof actual === "string" && expected !== actual) {
      return compact ? blocks(expected, actual, false) : unified(Diff.string.run(expected, actual), context);
    }

    const display = createShow({
      ...config,
      overrideFormatters: config.formatters,
      compact: false,
      colors: false,
      stylize: stylizeNoColor,
    });
    const left  = display(expected);
    const right = display(actual);
    if (left === right) {
      return blocks(
        expected,
        actual,
        false,
        "Both values display the same text. Review whether the assertion requires the same object or uses a custom equality rule (Eq).",
      );
    }
    if (!changed) {
      return blocks(expected, actual, false, "The diff reported no differences, but the assertion failed.");
    }
    if (compact) {
      return blocks(expected, actual, false);
    }
    return unified(runDiffComputation(compareLines(left, right, { escapeBackslashes: false })), context);
  });
}
