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
