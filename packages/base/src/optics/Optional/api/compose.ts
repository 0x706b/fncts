import { identity } from "@fncts/base/data/function";
import { POptional } from "@fncts/base/optics/Optional/definition";

/**
 * @@ fluent fncts.optics.POptional compose 3
 */
export function compose<S, T, A, B, C, D>(
  self: POptional<S, T, A, B>,
  that: POptional<A, B, C, D>,
): POptional<S, T, C, D> {
  return POptional({
    getOrModify: (s) =>
      self.getOrModify(s).flatMap((a) => that.getOrModify(a).bimap((b) => s.pipe(self.set(b)), identity)),
    set: (d) => self.modify(that.set(d)),
  });
}
