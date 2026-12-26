import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { withConfig } from "@fncts/base/data/Showable/context";
import { formatBlock, formatProperty, getToStringTag, makeFormatter } from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { getConstructorName, getKeys, getPrefix } from "@fncts/base/data/Showable/util";
import { isObject } from "@fncts/base/util/predicates";

/**
 * Fallback formatter for plain objects, null-prototype objects, and class instances.
 * Formats own keys (respecting `config.showHidden`) and dimmed prototype properties.
 */
export const objectFormatter: Formatter = makeFormatter("object", isObject, (value: object) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag       = getToStringTag(value, config.showHidden);
    const keys      = getKeys(value, config.showHidden);
    const protoKeys = protoProps.toArray;
    const rawPrefix = getPrefix(constructor, tag, "Object").trimEnd();
    const summary   = constructor !== null ? rawPrefix : rawPrefix.slice(1, -1);
    const prefix    = constructor === "Object" && tag === "" ? undefined : ShowDoc.text(rawPrefix);

    return formatBlock({
      summary,
      prefix,
      open: "{",
      close: "}",
      entries: () =>
        [
          ...keys.map((key) => formatProperty(value, key)),
          ...protoKeys.map((key) => formatProperty(value, key, { isProto: true })),
        ].sequence(),
    });
  }),
);
