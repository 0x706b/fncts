import { PTraversal } from "@fncts/base/optics/Traversal/definition";

/**
 * @@ fluent fncts.optics.PTraversal compose 4
 */
export function compose<S, T, A, B, C, D>(
  self: PTraversal<S, T, A, B>,
  that: PTraversal<A, B, C, D>,
): PTraversal<S, T, C, D> {
  return PTraversal<S, T, C, D>({
    modifyA: (F) => (f) => self.modifyA(F)(that.modifyA(F)(f)),
  });
}
