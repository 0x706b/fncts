import type { PIsoPartiallyApplied } from "@fncts/base/optics/Iso/definition";
import type { PLens } from "@fncts/base/optics/Lens";
import type { PPrism } from "@fncts/base/optics/Prism";

import { PIso } from "@fncts/base/optics/Iso/definition";

/**
 * @@ fluent fncts.optics.PIso compose
 */
export function compose<S, T, A, B, C, D>(self: PIso<S, T, A, B>, that: PIso<A, B, C, D>): PIso<S, T, C, D> {
  return PIso({
    get: self.get.compose(that.get),
    reverseGet: that.reverseGet.compose(self.reverseGet),
  });
}

/**
 * @@ fluent global focus
 */
export function focus<S, T, A, B>(self: S, iso: PIso<S, T, A, B>): PIsoPartiallyApplied<T, A, B> {
  return {
    ...self.focus(iso as PLens<S, T, A, B>),
    ...self.focus(iso as PPrism<S, T, A, B>),
  };
}
