import { identity } from "@fncts/base/data/function";
import { PPrism } from "@fncts/base/optics/Prism/definition";

/**
 * @@ fluent fncts.optics.PPrism compose
 */
export function compose<S, T, A, B, C, D>(self: PPrism<S, T, A, B>, that: PPrism<A, B, C, D>): PPrism<S, T, C, D> {
  return PPrism({
    getOrModify: (s) =>
      self.getOrModify(s).flatMap((a) => that.getOrModify(a).bimap((b) => s.pipe(self.set(b)), identity)),
    reverseGet: that.reverseGet.compose(self.reverseGet),
  });
}
