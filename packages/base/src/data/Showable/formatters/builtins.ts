import type { ShowComputation } from "@fncts/base/data/Showable/context";
import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { withConfig } from "@fncts/base/data/Showable/context";
import { formatBlock, formatProperty, getToStringTag, makeFormatter } from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { getConstructorName, getFunctionBase, getKeys, getPrefix } from "@fncts/base/data/Showable/util";
import { isDate, isFunction, isPromise, isRegExp, isWeakMap, isWeakSet } from "@fncts/base/util/predicates";

function formatWithExtras(
  value: object,
  base: string,
  summary: string,
  keys: ReadonlyArray<PropertyKey>,
  protoKeys: ReadonlyArray<PropertyKey>,
): ShowComputation {
  if (keys.length === 0 && protoKeys.length === 0) {
    return Pure.succeedNow(ShowDoc.text(base));
  }
  return formatBlock({
    summary,
    prefix: ShowDoc.text(base),
    open: "{",
    close: "}",
    entries: () =>
      [
        ...keys.map((key) => formatProperty(value, key)),
        ...protoKeys.map((key) => formatProperty(value, key, { isProto: true })),
      ].sequence(),
  });
}

/**
 * Formats functions and classes with their base header plus any own or prototype properties.
 */
export const functionFormatter: Formatter = makeFormatter("function", isFunction, (value: Function) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag        = getToStringTag(value, config.showHidden);
    const base       = getFunctionBase(value, constructor, tag);
    const keys       = getKeys(value, config.showHidden);
    const rawSummary = getPrefix(constructor, tag, "Function").trimEnd();
    const summary    = constructor !== null ? rawSummary : rawSummary.slice(1, -1);
    return formatWithExtras(value, base, summary, keys, protoProps.toArray);
  }),
);

/**
 * Formats `RegExp` instances using `RegExp.prototype.toString`, plus any extra properties.
 */
export const regExpFormatter: Formatter = makeFormatter("regExp", isRegExp, (value: RegExp) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag        = getToStringTag(value, config.showHidden);
    const str        = RegExp.prototype.toString.call(constructor !== null ? value : new RegExp(value));
    const prefix     = getPrefix(constructor, tag, "RegExp");
    const base       = prefix !== "RegExp " ? `${prefix}${str}` : str;
    const keys       = getKeys(value, config.showHidden);
    const rawSummary = prefix.trimEnd();
    const summary    = constructor !== null ? rawSummary : rawSummary.slice(1, -1);
    return formatWithExtras(value, base, summary, keys, protoProps.toArray);
  }),
);

/**
 * Formats `Date` instances as ISO strings (or `toString()` for invalid dates), plus any extra properties.
 */
export const dateFormatter: Formatter = makeFormatter("date", isDate, (value: Date) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag        = getToStringTag(value, config.showHidden);
    const str        = Number.isNaN(value.getTime()) ? value.toString() : value.toISOString();
    const prefix     = getPrefix(constructor, tag, "Date");
    const base       = prefix !== "Date " ? `${prefix}${str}` : str;
    const keys       = getKeys(value, config.showHidden);
    const rawSummary = prefix.trimEnd();
    const summary    = constructor !== null ? rawSummary : rawSummary.slice(1, -1);
    return formatWithExtras(value, base, summary, keys, protoProps.toArray);
  }),
);

/**
 * Formats `Promise` instances as `Promise {}` (respecting subclass constructor and `Symbol.toStringTag`).
 */
export const promiseFormatter: Formatter = makeFormatter("promise", isPromise, (value: Promise<unknown>) =>
  withConfig((config) => {
    const [constructor] = getConstructorName(value);
    const tag           = getToStringTag(value, config.showHidden);
    return Pure.succeedNow(ShowDoc.text(`${getPrefix(constructor, tag, "Promise")}{}`));
  }),
);

/**
 * Formats `WeakSet` instances as `WeakSet {}` (respecting subclass constructor and `Symbol.toStringTag`).
 */
export const weakSetFormatter: Formatter = makeFormatter("weakSet", isWeakSet, (value: WeakSet<object>) =>
  withConfig((config) => {
    const [constructor] = getConstructorName(value);
    const tag           = getToStringTag(value, config.showHidden);
    return Pure.succeedNow(ShowDoc.text(`${getPrefix(constructor, tag, "WeakSet")}{}`));
  }),
);

/**
 * Formats `WeakMap` instances as `WeakMap {}` (respecting subclass constructor and `Symbol.toStringTag`).
 */
export const weakMapFormatter: Formatter = makeFormatter("weakMap", isWeakMap, (value: WeakMap<object, unknown>) =>
  withConfig((config) => {
    const [constructor] = getConstructorName(value);
    const tag           = getToStringTag(value, config.showHidden);
    return Pure.succeedNow(ShowDoc.text(`${getPrefix(constructor, tag, "WeakMap")}{}`));
  }),
);

/**
 * Formats `Pure` values as `Z {}` or `Z (ConstructorName) {}`.
 */
export const pureFormatter: Formatter = makeFormatter(
  "pure",
  Pure.isPure,
  (value: Pure<any, any, any, any, any, any>) => {
    const [constructor] = getConstructorName(value as object);
    return Pure.succeedNow(ShowDoc.text(constructor !== null ? `Z (${constructor}) {}` : "Z {}"));
  },
);
