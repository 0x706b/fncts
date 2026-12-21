import type * as P from "@fncts/base/typeclass";

import { PTraversal } from "@fncts/base/optics/Traversal/definition";

/**
 * @@ static fncts.optics.PTraversalOps fromTraversable
 */
export function fromTraversable<F extends Kind<Out<_>>>(T: P.Traversable<F>) {
  return <A, B>() =>
    PTraversal<F<A>, F<B>, A, B>({
      modifyA: (G) => (f) => (s) => T.traverse(s, f, G),
    });
}
