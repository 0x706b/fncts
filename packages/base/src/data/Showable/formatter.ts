import type { ShowComputation, ShowComputationZ, ShowState } from "@fncts/base/data/Showable/context";

import { withConfig } from "@fncts/base/data/Showable/context";
import { ShowDoc } from "@fncts/base/data/Showable/doc";
import {
  escapeFn,
  keyStrRegExp,
  pluralize,
  strEscape,
  strEscapeSequencesReplacer,
} from "@fncts/base/data/Showable/util";
import { isFunction, isObject, isSymbol } from "@fncts/base/util/predicates";

export interface Formatter {
  readonly name: string;
  readonly format: (value: unknown) => Maybe<ShowComputation>;
}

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

export interface FormattedEntries {
  readonly entries: ReadonlyArray<ShowDoc>;
  readonly hasTrailer?: boolean;
}

export interface FormatBlockArgs {
  readonly summary: string;
  readonly prefix?: ShowDoc;
  readonly open: string;
  readonly close: string;
  readonly separator?: string;
  readonly groupable?: boolean;
  readonly hasTrailer?: boolean;
  readonly entries: () => ShowComputationZ<ReadonlyArray<ShowDoc> | FormattedEntries>;
}

export interface FormatPropertyOptions {
  readonly descriptor?: PropertyDescriptor;
  readonly valueOnly?: boolean;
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

function dimDoc(doc: ShowDoc): ShowDoc {
  switch (doc._tag) {
    case "Text":
      return ShowDoc.styled(doc.text, "dim");
    case "Styled":
      return doc.group === "dim" ? doc : ShowDoc.styled(doc.text, "dim");
    case "Concat":
      return ShowDoc.concat(...doc.docs.map(dimDoc));
    case "Lines":
      return ShowDoc.lines(doc.lines.map(dimDoc));
    case "Block":
      return ShowDoc.block({
        ...doc,
        prefix: doc.prefix !== undefined ? dimDoc(doc.prefix) : undefined,
        entries: doc.entries.map(dimDoc),
      });
  }
}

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
    let keyDoc: ShowDoc;
    if (isSymbol(key)) {
      const tmp = key.toString().replace(strEscapeSequencesReplacer, escapeFn);
      keyDoc    = ShowDoc.concat(ShowDoc.text("["), ShowDoc.styled(tmp, "symbol"), ShowDoc.text("]"));
    } else if (key === "__proto__") {
      keyDoc = ShowDoc.text("['__proto__']");
    } else if (descriptor.enumerable === false) {
      const tmp = key.toString().replace(strEscapeSequencesReplacer, escapeFn);
      keyDoc    = ShowDoc.text(`[${tmp}]`);
    } else if (keyStrRegExp.test(String(key))) {
      keyDoc = ShowDoc.text(String(key));
    } else {
      keyDoc = ShowDoc.styled(strEscape(String(key)), "string");
    }
    return valueComp.map((valDoc) => {
      const propDoc = ShowDoc.concat(keyDoc, ShowDoc.text(": "), valDoc);
      return options?.isProto === true ? dimDoc(propDoc) : propDoc;
    });
  });
}

export function formatEntries(computations: ReadonlyArray<ShowComputation>): ShowComputationZ<ReadonlyArray<ShowDoc>> {
  let acc: ShowComputationZ<ReadonlyArray<ShowDoc>> = Pure.succeedNow([]);
  for (let i = 0; i < computations.length; i++) {
    const comp = computations[i]!;
    acc        = acc.flatMap((items) => comp.map((item) => [...items, item]));
  }
  return acc;
}

export function formatSequence(
  values: Iterable<unknown>,
  options?: { readonly maxLength?: number },
): ShowComputationZ<FormattedEntries> {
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
    return formatEntries(items.map((item) => formatValue(item))).map((entries) => {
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
