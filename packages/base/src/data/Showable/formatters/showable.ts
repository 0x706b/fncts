import type { Formatter } from "@fncts/base/data/Showable/formatter";

import { getShowableMethod, isShowable } from "@fncts/base/data/Showable/definition";
import { ShowDoc } from "@fncts/base/data/Showable/doc";
import { makeFormatter } from "@fncts/base/data/Showable/formatter";

export const showableFormatter: Formatter = makeFormatter("showable", isShowable, (value) =>
  Pure.defer(() => {
    const method = getShowableMethod(value);
    return method !== undefined ? method.call(value) : Pure.succeedNow(ShowDoc.empty);
  }),
);
