import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { withConfig } from "@fncts/base/data/Showable/context";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { pluralize, strEscape } from "@fncts/base/data/Showable/util";

function isPrimitive(value: unknown): value is undefined | null | string | number | boolean | bigint | symbol {
  if (value === null || value === undefined) {
    return true;
  }
  const type = typeof value;
  return type === "string" || type === "number" || type === "boolean" || type === "bigint" || type === "symbol";
}

/**
 * Formats JavaScript primitive values (`undefined`, `null`, `string`, `number`, `boolean`,
 * `bigint`, and `symbol`). Truncates strings at `config.maxStringLength` and splits
 * multiline strings on newlines when `config.compact !== true`.
 */
export const primitivesFormatter: Formatter = {
  name: "primitives",
  format(value) {
    if (!isPrimitive(value)) {
      return Nothing();
    }
    if (value === undefined) {
      return Just(Pure.succeedNow(ShowDoc.styled("undefined", "undefined")));
    }
    if (value === null) {
      return Just(Pure.succeedNow(ShowDoc.styled("null", "null")));
    }
    switch (typeof value) {
      case "string":
        return Just(
          withConfig((config) => {
            let result  = value;
            let trailer = "";
            if (value.length > config.maxStringLength) {
              const remaining = value.length - config.maxStringLength;
              result          = result.slice(0, config.maxStringLength);
              trailer         = `... ${remaining} more character${pluralize(remaining)}`;
            }
            if (
              config.compact !== true &&
              result.length > 16 &&
              result.length > config.breakLength - config.indentationLevel - 4 &&
              result.includes("\n")
            ) {
              const segments = result.split(/(?<=\n)/);
              const lines    = segments.map((line, idx) => {
                const escaped = ShowDoc.styled(strEscape(line), "string");
                const isLast  = idx === segments.length - 1;
                if (isLast) {
                  return trailer !== "" ? ShowDoc.concat(escaped, ShowDoc.text(trailer)) : escaped;
                }
                return ShowDoc.concat(escaped, ShowDoc.text(" +"));
              });
              return Pure.succeedNow(ShowDoc.lines(lines));
            }
            const escaped = ShowDoc.styled(strEscape(result), "string");
            return Pure.succeedNow(trailer !== "" ? ShowDoc.concat(escaped, ShowDoc.text(trailer)) : escaped);
          }),
        );
      case "number":
        return Just(Pure.succeedNow(ShowDoc.styled(value.toString(10), "number")));
      case "boolean":
        return Just(Pure.succeedNow(ShowDoc.styled(value ? "true" : "false", "boolean")));
      case "bigint":
        return Just(Pure.succeedNow(ShowDoc.styled(`${value.toString()}n`, "bigint")));
      case "symbol":
        return Just(Pure.succeedNow(ShowDoc.styled(value.toString(), "symbol")));
    }
  },
};
