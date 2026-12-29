import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { FoldableWithIndex } from "@fncts/base/typeclass/FoldableWithIndex";
import type { FunctorWithIndex } from "@fncts/base/typeclass/FunctorWithIndex";
import type { Traversable } from "@fncts/base/typeclass/Traversable";

/**
 * @@ type fncts.TraversableWithIndex
 * @@ companion fncts.TraversableWithIndexOps
 * @@ derive nominal
 */
export interface TraversableWithIndex<F extends Kind<Out<_>>, K>
  extends FunctorWithIndex<F, K>, FoldableWithIndex<F, K>, Traversable<F> {
  readonly traverseWithIndex: <G extends Kind<Out<_>>, A, B>(
    ta: F<A>,
    f: (i: K, a: A) => G<B>,
    /** @@ auto */ G: Applicative<G>,
  ) => G<F<B>>;
}
