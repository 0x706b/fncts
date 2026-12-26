import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { getShowableMethod, isShowable } from "@fncts/base/data/Showable/definition";
import { makeFormatter } from "@fncts/base/data/Showable/formatter";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";

/**
 * Formats objects implementing a data-property `[Symbol.showable]()` method without invoking getters.
 */
export const showableFormatter: Formatter = makeFormatter("showable", isShowable, (value) =>
  Pure.defer(() => {
    const method = getShowableMethod(value);
    return method !== undefined ? method.call(value) : Pure.succeedNow(ShowDoc.empty);
  }),
);
