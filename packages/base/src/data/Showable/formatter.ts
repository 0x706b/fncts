import type { PShowComputation, ShowComputation, ShowState } from "@fncts/base/data/Showable/env";

import { withConfig } from "@fncts/base/data/Showable/env";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import {
  escapeFn,
  keyStrRegExp,
  pluralize,
  strEscape,
  strEscapeSequencesReplacer,
} from "@fncts/base/data/Showable/util";
import { isFunction, isObject, isSymbol } from "@fncts/base/util/predicates";

/**
 * A pluggable formatter evaluated sequentially by `formatValue`.
 * The first formatter returning `Just` handles the value.
 */
export interface Formatter {
  /** Descriptive name identifying this formatter. */
  readonly name: string;
  /** Returns `Just(computation)` if this formatter handles `value`, or `Nothing()` to pass to the next. */
  readonly format: (value: unknown) => Maybe<ShowComputation>;
}

/**
 * Constructs a typed `Formatter` from a name, type guard, and formatting function.
 */
export function makeFormatter<A>(
  name: string,
  guard: (value: unknown) => value is A,
  format: (value: A) => ShowComputation,
): Formatter {
  return {
    name,
    format: (value) => (guard(value) ? Just(format(value)) : Nothing()),
  };
}

/**
 * Formatted block entries paired with an optional trailer flag.
 */
export interface FormattedEntries {
  /** Rendered entry documents for the block body. */
  readonly entries: ReadonlyArray<ShowDoc>;
  /** Whether the last entry is a truncation trailer (e.g. `... N more items`) kept on its own line. */
  readonly hasTrailer?: boolean;
}

/**
 * Arguments passed to `formatBlock` to construct a depth-limited container `ShowDoc.Block`.
 */
export interface FormatBlockArgs {
  /** Short label displayed as `[summary]` when the container exceeds `config.depth`. */
  readonly summary: string;
  /** Optional header document rendered before the opening delimiter. */
  readonly prefix?: ShowDoc;
  /** Opening delimiter string (e.g. `"{"` or `"["`). */
  readonly open: string;
  /** Closing delimiter string (e.g. `"}"` or `"]"`). */
  readonly close: string;
  /** Entry separator string (defaults to `","`). */
  readonly separator?: string;
  /** Whether multiline entries may be arranged into aligned columns when `config.groupElements` is enabled. */
  readonly groupable?: boolean;
  /** Whether the final entry is a truncation trailer kept on its own line. */
  readonly hasTrailer?: boolean;
  /** Lazy computation producing the block's entries; skipped when `state.depth > config.depth`. */
  readonly entries: () => PShowComputation<ReadonlyArray<ShowDoc> | FormattedEntries>;
}

/**
 * Options controlling how `formatProperty` inspects and renders a property.
 */
export interface FormatPropertyOptions {
  /** Explicit property descriptor to use instead of looking it up on `value`. */
  readonly descriptor?: PropertyDescriptor;
  /** When `true`, renders only the formatted value without the key prefix. */
  readonly valueOnly?: boolean;
  /** When `true`, dims the rendered property to indicate it came from a prototype. */
  readonly isProto?: boolean;
}

function isFormattedEntries(value: ReadonlyArray<ShowDoc> | FormattedEntries): value is FormattedEntries {
  return !Array.isArray(value);
}

function safeFallback(value: unknown): ShowDoc {
  try {
    return ShowDoc.text(String(value));
  } catch {
    return ShowDoc.text("[object]");
  }
}

/**
 * Formats any value by running the first matching formatter in `config.formatters`,
 * with centralized reference-identity cycle detection (`<ref *N>` / `[Circular *N]`).
 */
export function formatValue(value: unknown): ShowComputation {
  return withConfig((config) => {
    let matched: ShowComputation | undefined;
    for (let i = 0; i < config.formatters.length; i++) {
      const result = config.formatters[i]!.format(value);
      if (result.isJust()) {
        matched = result.value;
        break;
      }
    }
    if (matched === undefined) {
      return Pure.succeedNow(safeFallback(value));
    }
    const computation = matched;
    if (!isObject(value) && !isFunction(value)) {
      return computation;
    }
    return Pure.getsPure((state: ShowState) => {
      if (state.seen.some((v) => v === value)) {
        return Pure.modify((s: ShowState) => {
          const existing = s.circular.get(value);
          if (existing !== undefined) {
            return [existing, s] as const;
          }
          const nextId       = s.circular.size + 1;
          const nextCircular = new Map(s.circular);
          nextCircular.set(value, nextId);
          return [nextId, { ...s, circular: nextCircular }] as const;
        }).map((id) => ShowDoc.styled(`[Circular *${id}]`, "special"));
      }
      const prevSeen = state.seen;
      return Pure.put<ShowState>({ ...state, seen: [...prevSeen, value] })
        .zipRight(computation)
        .flatMap((doc) =>
          Pure.modify((s: ShowState) => {
            const refId  = s.circular.get(value);
            const result =
              refId !== undefined
                ? ShowDoc.concat(ShowDoc.styled(`<ref *${refId}>`, "special"), ShowDoc.text(" "), doc)
                : doc;
            return [result, { ...s, seen: prevSeen }] as const;
          }),
        );
    });
  });
}

/**
 * Builds a depth-limited `ShowDoc.Block`. Checks `state.depth > config.depth` before
 * evaluating the lazy `entries` computation; when exceeded, emits `[summary]` styled
 * as `"special"` without traversing children.
 */
export function formatBlock(args: FormatBlockArgs): ShowComputation {
  return withConfig((config) =>
    Pure.getsPure((state: ShowState) => {
      if (state.depth > config.depth) {
        return Pure.succeedNow(ShowDoc.styled(`[${args.summary}]`, "special"));
      }
      const prevDepth = state.depth;
      return Pure.put<ShowState>({ ...state, depth: prevDepth + 1 })
        .zipRight(Pure.defer(args.entries))
        .map((result) => {
          const entries    = isFormattedEntries(result) ? result.entries : result;
          const hasTrailer = isFormattedEntries(result) ? (result.hasTrailer ?? args.hasTrailer) : args.hasTrailer;
          return ShowDoc.block({
            prefix: args.prefix,
            open: args.open,
            close: args.close,
            separator: args.separator,
            groupable: args.groupable,
            hasTrailer,
            entries,
          });
        })
        .zipLeft(Pure.update((s: ShowState) => ({ ...s, depth: prevDepth })));
    }),
  );
}

/**
 * Walks the prototype chain of `value` and returns the first property descriptor found for `key`.
 */
export function getOwnOrInheritedDescriptor(value: object, key: PropertyKey): PropertyDescriptor | undefined {
  let owner: object | null = value;
  while (owner !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key);
    if (descriptor !== undefined) {
      return descriptor;
    }
    owner = Object.getPrototypeOf(owner);
  }
  return undefined;
}

/**
 * Returns the `Symbol.toStringTag` string for `value` unless it is shadowed by an own
 * property (own property when `showHidden` is `true`, enumerable own property otherwise).
 */
export function getToStringTag(value: object, showHidden: boolean): string {
  const descriptor = getOwnOrInheritedDescriptor(value, Symbol.toStringTag);
  if (descriptor === undefined || typeof descriptor.value !== "string") {
    return "";
  }
  const tag = descriptor.value;
  if (
    tag !== "" &&
    (showHidden ? Object.prototype.hasOwnProperty : Object.prototype.propertyIsEnumerable).call(
      value,
      Symbol.toStringTag,
    )
  ) {
    return "";
  }
  return tag;
}

/** Formats a property key, including symbol and non-enumerable bracketed keys. */
export function formatPropertyKey(key: unknown, enumerable = true): ShowDoc {
  if (isSymbol(key)) {
    const tmp = key.toString().replace(strEscapeSequencesReplacer, escapeFn);
    return ShowDoc.concat(ShowDoc.text("["), ShowDoc.styled(tmp, "symbol"), ShowDoc.text("]"));
  }
  if (key === "__proto__") {
    return ShowDoc.text("['__proto__']");
  }
  if (!enumerable) {
    const tmp = String(key).replace(strEscapeSequencesReplacer, escapeFn);
    return ShowDoc.text(`[${tmp}]`);
  }
  return keyStrRegExp.test(String(key)) ? ShowDoc.text(String(key)) : ShowDoc.styled(strEscape(String(key)), "string");
}

/**
 * Formats a single property of `value` without invoking getters. Handles symbol keys,
 * `__proto__`, non-enumerable bracketed keys, string-escaped keys, and prototype dimming.
 */
export function formatProperty(value: object, key: PropertyKey, options?: FormatPropertyOptions): ShowComputation {
  return Pure.defer(() => {
    const descriptor = options?.descriptor ??
      getOwnOrInheritedDescriptor(value, key) ?? {
        value: undefined,
        enumerable: true,
      };
    let valueComp: ShowComputation;
    if ("value" in descriptor) {
      valueComp = formatValue(descriptor.value);
    } else if (descriptor.get !== undefined) {
      valueComp = Pure.succeedNow(ShowDoc.text(descriptor.set !== undefined ? "[Getter/Setter]" : "[Getter]"));
    } else if (descriptor.set !== undefined) {
      valueComp = Pure.succeedNow(ShowDoc.text("Setter"));
    } else {
      valueComp = Pure.succeedNow(ShowDoc.styled("undefined", "undefined"));
    }
    if (options?.valueOnly === true) {
      return valueComp;
    }
    const keyDoc = formatPropertyKey(key, descriptor.enumerable);
    return valueComp.map((valDoc) => {
      const propDoc = ShowDoc.concat(keyDoc, ShowDoc.text(": "), valDoc);
      return options?.isProto === true ? propDoc.dim : propDoc;
    });
  });
}

/**
 * Formats an iterable sequence up to `options.maxLength` (defaulting to `config.maxArrayLength`).
 * When additional items remain, appends `... N more item(s)` with `hasTrailer: true`.
 */
export function formatSequence(
  values: Iterable<unknown>,
  options?: { readonly maxLength?: number },
): PShowComputation<FormattedEntries> {
  return withConfig((config) => {
    const limit                 = Math.max(0, options?.maxLength ?? config.maxArrayLength);
    const items: Array<unknown> = [];
    let remaining               = 0;
    for (const item of values) {
      if (items.length < limit) {
        items.push(item);
      } else {
        remaining++;
      }
    }
    return items
      .traverse((item) => formatValue(item))
      .map((entries) => {
        if (remaining > 0) {
          return {
            entries: [...entries, ShowDoc.text(`... ${remaining} more item${pluralize(remaining)}`)],
            hasTrailer: true,
          };
        }
        return {
          entries,
          hasTrailer: false,
        };
      });
  });
}
