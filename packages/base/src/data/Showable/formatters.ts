import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { arrayFormatter } from "@fncts/base/data/Showable/formatters/array";
import {
  arrayBufferFormatter,
  dataViewFormatter,
  typedArrayFormatter,
} from "@fncts/base/data/Showable/formatters/binary";
import {
  dateFormatter,
  functionFormatter,
  promiseFormatter,
  pureFormatter,
  regExpFormatter,
  weakMapFormatter,
  weakSetFormatter,
} from "@fncts/base/data/Showable/formatters/builtins";
import { concFormatter, mapFormatter, setFormatter } from "@fncts/base/data/Showable/formatters/collections";
import { objectFormatter } from "@fncts/base/data/Showable/formatters/object";
import { primitivesFormatter } from "@fncts/base/data/Showable/formatters/primitives";
import { showableFormatter } from "@fncts/base/data/Showable/formatters/showable";

export {
  arrayBufferFormatter,
  arrayFormatter,
  concFormatter,
  dataViewFormatter,
  dateFormatter,
  functionFormatter,
  mapFormatter,
  objectFormatter,
  primitivesFormatter,
  promiseFormatter,
  pureFormatter,
  regExpFormatter,
  setFormatter,
  showableFormatter,
  typedArrayFormatter,
  weakMapFormatter,
  weakSetFormatter,
};

/**
 * Default ordered formatter pipeline used when `ShowOptions.overrideFormatters` is not set.
 * Precedence order:
 * 1. Primitives (`primitivesFormatter`)
 * 2. Custom `Symbol.showable` implementations (`showableFormatter`)
 * 3. Built-in collections, binary views, and JS/`Pure` types
 * 4. Plain object fallback (`objectFormatter`)
 */
export const defaultFormatters: ReadonlyArray<Formatter> = [
  primitivesFormatter,
  showableFormatter,
  concFormatter,
  setFormatter,
  mapFormatter,
  arrayFormatter,
  typedArrayFormatter,
  arrayBufferFormatter,
  dataViewFormatter,
  functionFormatter,
  regExpFormatter,
  dateFormatter,
  promiseFormatter,
  weakSetFormatter,
  weakMapFormatter,
  pureFormatter,
  objectFormatter,
];
