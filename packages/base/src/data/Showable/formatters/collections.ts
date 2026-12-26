import type { ShowComputation } from "@fncts/base/data/Showable/context";
import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { withConfig } from "@fncts/base/data/Showable/context";
import {
  formatBlock,
  formatProperty,
  formatSequence,
  formatValue,
  getToStringTag,
  makeFormatter,
} from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { getConstructorName, getKeys, getPrefix, pluralize } from "@fncts/base/data/Showable/util";
import { isMap, isSet } from "@fncts/base/util/predicates";

/**
 * Formats `Conc` sequences as groupable `Chunk (N) [...]` blocks truncated at `config.maxArrayLength`.
 */
export const concFormatter: Formatter = makeFormatter("conc", Conc.is, (value: Conc<unknown>) =>
  formatBlock({
    summary: "Chunk",
    prefix: ShowDoc.text(`Chunk (${value.length})`),
    open: "[",
    close: "]",
    groupable: true,
    entries: () => formatSequence(value),
  }),
);

/**
 * Formats `Set` instances, including any extra own or inherited prototype properties.
 */
export const setFormatter: Formatter = makeFormatter("set", isSet, (value: Set<unknown>) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag        = getToStringTag(value, config.showHidden);
    const prefixStr  = getPrefix(constructor, tag, "Set", `(${value.size})`).trimEnd();
    const rawSummary = getPrefix(constructor, tag, "Set").trimEnd();
    const summary    = constructor !== null ? rawSummary : rawSummary.slice(1, -1);
    const extraKeys  = getKeys(value, config.showHidden);
    const protoKeys  = protoProps.toArray;

    return formatBlock({
      summary,
      prefix: ShowDoc.text(prefixStr),
      open: "{",
      close: "}",
      entries: () =>
        formatSequence(value).flatMap((seq) => {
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

/**
 * Formats `Map` instances as `key => value` entries, truncated at `config.maxArrayLength`,
 * along with any extra own or inherited prototype properties.
 */
export const mapFormatter: Formatter = makeFormatter("map", isMap, (value: Map<unknown, unknown>) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag        = getToStringTag(value, config.showHidden);
    const prefixStr  = getPrefix(constructor, tag, "Map", `(${value.size})`).trimEnd();
    const rawSummary = getPrefix(constructor, tag, "Map").trimEnd();
    const summary    = constructor !== null ? rawSummary : rawSummary.slice(1, -1);
    const extraKeys  = getKeys(value, config.showHidden);
    const protoKeys  = protoProps.toArray;

    return formatBlock({
      summary,
      prefix: ShowDoc.text(prefixStr),
      open: "{",
      close: "}",
      entries: () => {
        const limit = Math.max(0, config.maxArrayLength);
        const entryComps: Array<ShowComputation> = [];
        let remaining = 0;
        for (const [k, v] of value) {
          if (entryComps.length < limit) {
            entryComps.push(
              formatValue(k).flatMap((kDoc) =>
                formatValue(v).map((vDoc) => ShowDoc.concat(kDoc, ShowDoc.text(" => "), vDoc)),
              ),
            );
          } else {
            remaining++;
          }
        }
        return entryComps.sequence().flatMap((mapEntries) => {
          const hasTrailer = remaining > 0 && extraKeys.length === 0 && protoKeys.length === 0;
          const entries    = remaining > 0
              ? [...mapEntries, ShowDoc.text(`... ${remaining} more item${pluralize(remaining)}`)]
              : mapEntries;
          if (extraKeys.length === 0 && protoKeys.length === 0) {
            return Pure.succeedNow({ entries, hasTrailer });
          }
          const extraComps: Array<ShowComputation> = [
            ...extraKeys.map((key) => formatProperty(value, key)),
            ...protoKeys.map((key) => formatProperty(value, key, { isProto: true })),
          ];
          return extraComps.sequence().map((extras) => ({
            entries: [...entries, ...extras],
            hasTrailer: false,
          }));
        });
      },
    });
  }),
);
