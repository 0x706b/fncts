import type { ShowComputation } from "@fncts/base/data/Showable/context";
import type { Formatter } from "@fncts/base/data/Showable/formatter";
import type { TypedArray } from "@fncts/base/util/predicates";

import { withConfig } from "@fncts/base/data/Showable/context";
import { formatBlock, formatProperty, getToStringTag, makeFormatter } from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { getConstructorName, getKeys, getPrefix, hex, pluralize } from "@fncts/base/data/Showable/util";
import { isAnyArrayBuffer, isArrayBuffer, isDataView, isTypedArray } from "@fncts/base/util/predicates";

const typedArrayProto                 = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayLengthGetter          = Object.getOwnPropertyDescriptor(typedArrayProto, "length")?.get;
const typedArrayTagGetter             = Object.getOwnPropertyDescriptor(typedArrayProto, Symbol.toStringTag)?.get;
const typedArrayBytesPerElementGetter = Object.getOwnPropertyDescriptor(typedArrayProto, "BYTES_PER_ELEMENT")?.get;
const typedArrayByteLengthGetter      = Object.getOwnPropertyDescriptor(typedArrayProto, "byteLength")?.get;
const typedArrayByteOffsetGetter      = Object.getOwnPropertyDescriptor(typedArrayProto, "byteOffset")?.get;
const typedArrayBufferGetter          = Object.getOwnPropertyDescriptor(typedArrayProto, "buffer")?.get;

const arrayBufferByteLengthGetter       = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength")?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== "undefined"
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "byteLength")?.get
    : undefined;

const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(DataView.prototype, "byteLength")?.get;
const dataViewByteOffsetGetter = Object.getOwnPropertyDescriptor(DataView.prototype, "byteOffset")?.get;
const dataViewBufferGetter     = Object.getOwnPropertyDescriptor(DataView.prototype, "buffer")?.get;

function getBufferByteLength(value: ArrayBuffer | SharedArrayBuffer): number {
  const getter = isArrayBuffer(value) ? arrayBufferByteLengthGetter : sharedArrayBufferByteLengthGetter;
  return getter!.call(value) as number;
}

/**
 * Formats `TypedArray` instances using native prototype getters, marking blocks as `groupable`
 * and appending hidden metadata properties when `config.showHidden` is `true`.
 */
export const typedArrayFormatter: Formatter = makeFormatter("typedArray", isTypedArray, (value: TypedArray) =>
  withConfig((config) => {
    const [constructor] = getConstructorName(value);
    const nativeTag     = typedArrayTagGetter?.call(value) as string;
    const tag           = getToStringTag(value, config.showHidden);
    const length        = typedArrayLengthGetter!.call(value) as number;
    const prefixStr     = getPrefix(constructor, tag, nativeTag, `(${length})`).trimEnd();
    const rawSummary    = getPrefix(constructor, tag, nativeTag).trimEnd();
    const summary       = constructor !== null ? rawSummary : rawSummary.slice(1, -1);

    return formatBlock({
      summary,
      prefix: ShowDoc.text(prefixStr),
      open: "[",
      close: "]",
      groupable: true,
      entries: () => {
        const maxLength                = Math.min(Math.max(0, config.maxArrayLength), length);
        const remaining                = length - maxLength;
        const elements: Array<ShowDoc> = [];
        const isNumber                 = length > 0 && typeof value[0] === "number";
        for (let i = 0; i < maxLength; i++) {
          const item = value[i]!;
          elements.push(
            isNumber
              ? ShowDoc.styled((item as number).toString(10), "number")
              : ShowDoc.styled(`${(item as bigint).toString()}n`, "bigint"),
          );
        }
        if (remaining > 0) {
          elements.push(ShowDoc.text(`... ${remaining} more item${pluralize(remaining)}`));
        }
        if (!config.showHidden) {
          return Pure.succeedNow({ entries: elements, hasTrailer: remaining > 0 });
        }
        const metaKeys: Array<readonly [string, unknown]> = [
          ["BYTES_PER_ELEMENT", typedArrayBytesPerElementGetter?.call(value) ?? value.BYTES_PER_ELEMENT],
          ["length", length],
          ["byteLength", typedArrayByteLengthGetter?.call(value)],
          ["byteOffset", typedArrayByteOffsetGetter?.call(value)],
          ["buffer", typedArrayBufferGetter?.call(value)],
        ];
        const metaComps: Array<ShowComputation> = metaKeys.map(([key, val]) =>
          formatProperty(value, key, { descriptor: { value: val, enumerable: false } }),
        );
        return metaComps.sequence().map((metaDocs) => ({
          entries: [...elements, ...metaDocs],
          hasTrailer: false,
        }));
      },
    });
  }),
);

/**
 * Formats `ArrayBuffer` and `SharedArrayBuffer` instances with hex byte previews
 * truncated at `config.maxArrayLength` (or `(detached)` if detached).
 */
export const arrayBufferFormatter: Formatter = makeFormatter(
  "arrayBuffer",
  isAnyArrayBuffer,
  (value: ArrayBuffer | SharedArrayBuffer) =>
    withConfig((config) => {
      const [constructor, protoProps] = getConstructorName(value);
      const tag       = getToStringTag(value, config.showHidden);
      const arrayType = isArrayBuffer(value) ? "ArrayBuffer" : "SharedArrayBuffer";
      const prefixStr = getPrefix(constructor, tag, arrayType).trimEnd();
      const summary   = constructor !== null ? prefixStr : prefixStr.slice(1, -1);
      const extraKeys = getKeys(value, config.showHidden).filter((key) => key !== "byteLength");
      const protoKeys = protoProps.toArray;

      return formatBlock({
        summary,
        prefix: ShowDoc.text(prefixStr),
        open: "{",
        close: "}",
        entries: () => {
          const byteLength = getBufferByteLength(value);
          let contentDoc: ShowDoc;
          try {
            const view  = new Uint8Array(value);
            const slice = view.slice(0, Math.min(Math.max(0, config.maxArrayLength), view.length));
            let str     = hex(slice)
              .replace(/(.{2})/g, "$1 ")
              .trim();
            const remaining = view.length - Math.max(0, config.maxArrayLength);
            if (remaining > 0) {
              str += ` ... ${remaining} more byte${pluralize(remaining)}`;
            }
            contentDoc = ShowDoc.text(`[Uint8Contents]: <${str}>`);
          } catch {
            contentDoc = ShowDoc.text("(detached)");
          }
          const propComps: Array<ShowComputation> = [
            formatProperty(value, "byteLength", { descriptor: { value: byteLength, enumerable: true } }),
            ...extraKeys.map((key) => formatProperty(value, key)),
            ...protoKeys.map((key) => formatProperty(value, key, { isProto: true })),
          ];
          return propComps.sequence().map((props) => [contentDoc, ...props]);
        },
      });
    }),
);

/**
 * Formats `DataView` instances using native getters for `byteLength`, `byteOffset`, and `buffer`,
 * plus any extra own or inherited prototype properties.
 */
export const dataViewFormatter: Formatter = makeFormatter("dataView", isDataView, (value: DataView) =>
  withConfig((config) => {
    const [constructor, protoProps] = getConstructorName(value);
    const tag       = getToStringTag(value, config.showHidden);
    const prefixStr = getPrefix(constructor, tag, "DataView").trimEnd();
    const summary   = constructor !== null ? prefixStr : prefixStr.slice(1, -1);
    const extraKeys = getKeys(value, config.showHidden).filter(
      (key) => key !== "byteLength" && key !== "byteOffset" && key !== "buffer",
    );
    const protoKeys = protoProps.toArray;

    return formatBlock({
      summary,
      prefix: ShowDoc.text(prefixStr),
      open: "{",
      close: "}",
      entries: () => {
        const byteLength = dataViewByteLengthGetter!.call(value) as number;
        const byteOffset = dataViewByteOffsetGetter!.call(value) as number;
        const buffer     = dataViewBufferGetter!.call(value) as ArrayBufferLike;
        const propComps: Array<ShowComputation> = [
          formatProperty(value, "byteLength", { descriptor: { value: byteLength, enumerable: true } }),
          formatProperty(value, "byteOffset", { descriptor: { value: byteOffset, enumerable: true } }),
          formatProperty(value, "buffer", { descriptor: { value: buffer, enumerable: true } }),
          ...extraKeys.map((key) => formatProperty(value, key)),
          ...protoKeys.map((key) => formatProperty(value, key, { isProto: true })),
        ];
        return propComps.sequence();
      },
    });
  }),
);
