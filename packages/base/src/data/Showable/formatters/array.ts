import type { PShowComputation, ShowComputation } from "@fncts/base/data/Showable/context";
import type { FormattedEntries, Formatter } from "@fncts/base/data/Showable/formatter";

import { withConfig } from "@fncts/base/data/Showable/context";
import { formatBlock, formatProperty, getToStringTag, makeFormatter } from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { getConstructorName, getKeys, getPrefix, numberRegExp, pluralize } from "@fncts/base/data/Showable/util";
import { isArray } from "@fncts/base/util/predicates";

const MAX_ARRAY_INDEX = 2 ** 32 - 1;
const MAX_ENTRIES     = 2 ** 32 - 2;

function isArrayIndexKey(key: PropertyKey): boolean {
  if (typeof key !== "string") {
    return false;
  }
  const index = Number(key);
  return Number.isInteger(index) && index >= 0 && index < MAX_ARRAY_INDEX && String(index) === key;
}

function formatSparseTail(
  value: ReadonlyArray<unknown>,
  maxLength: number,
  initial: ReadonlyArray<ShowComputation>,
  startIndex: number,
  startOutputLength: number,
): PShowComputation<FormattedEntries> {
  const keys = Object.keys(value);
  const comps: Array<ShowComputation> = [...initial];
  let index        = startIndex;
  let outputLength = startOutputLength;

  for (let i = startIndex; i < keys.length && outputLength < maxLength; i++) {
    const key = keys[i]!;
    const tmp = +key;
    if (tmp > MAX_ENTRIES) {
      break;
    }
    if (`${index}` !== key) {
      if (!numberRegExp.test(key)) {
        break;
      }
      const emptyItems = tmp - index;
      const message    = `<${emptyItems} empty item${pluralize(emptyItems)}>`;
      comps.push(Pure.succeedNow(ShowDoc.styled(message, "undefined")));
      outputLength++;
      index = tmp;
      if (outputLength === maxLength) {
        break;
      }
    }
    comps.push(formatProperty(value, key, { valueOnly: true }));
    outputLength++;
    index++;
  }

  const remaining = value.length - index;
  let hasTrailer  = false;
  if (outputLength !== maxLength) {
    if (remaining > 0) {
      comps.push(Pure.succeedNow(ShowDoc.styled(`<${remaining} empty item${pluralize(remaining)}>`, "undefined")));
    }
  } else if (remaining > 0) {
    comps.push(Pure.succeedNow(ShowDoc.text(`... ${remaining} more item${pluralize(remaining)}`)));
    hasTrailer = true;
  }

  return comps.sequence().map((entries) => ({ entries, hasTrailer }));
}

function formatArrayElements(
  value: ReadonlyArray<unknown>,
  maxArrayLength: number,
): PShowComputation<FormattedEntries> {
  const limit                         = Math.min(Math.max(0, maxArrayLength), value.length);
  const remaining                     = value.length - limit;
  const comps: Array<ShowComputation> = [];
  for (let i = 0; i < limit; i++) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      return formatSparseTail(value, limit, comps, i, i);
    }
    comps.push(formatProperty(value, i, { valueOnly: true }));
  }
  let hasTrailer = false;
  if (remaining > 0) {
    comps.push(Pure.succeedNow(ShowDoc.text(`... ${remaining} more item${pluralize(remaining)}`)));
    hasTrailer = true;
  }
  return comps.sequence().map((entries) => ({ entries, hasTrailer }));
}

/**
 * Formats dense arrays, sparse arrays (with `<N empty item(s)>`), extra non-index properties,
 * and inherited prototype properties. Marks blocks as `groupable`.
 */
export const arrayFormatter: Formatter = makeFormatter("array", isArray, (value) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag        = getToStringTag(value, config.showHidden);
    const prefixStr  = getPrefix(constructor, tag, "Array", `(${value.length})`).trimEnd();
    const rawSummary = getPrefix(constructor, tag, "Array").trimEnd();
    const summary    = constructor !== null ? rawSummary : rawSummary.slice(1, -1);
    const extraKeys  = getKeys(value, config.showHidden).filter((key) => !isArrayIndexKey(key));
    const protoKeys  = protoProps.toArray;

    return formatBlock({
      summary,
      prefix: ShowDoc.text(prefixStr),
      open: "[",
      close: "]",
      groupable: true,
      entries: () =>
        formatArrayElements(value, config.maxArrayLength).flatMap((seq) => {
          if (extraKeys.length === 0 && protoKeys.length === 0) {
            return Pure.succeedNow(seq);
          }
          const extraComps: Array<ShowComputation> = [
            ...extraKeys.map((key) => formatProperty(value, key)),
            ...protoKeys.map((key) => formatProperty(value, key, { isProto: true })),
          ];
          return extraComps.sequence().map((extras) => ({
            entries: [...seq.entries, ...extras],
            hasTrailer: false,
          }));
        }),
    });
  }),
);
