import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { FilterableWithIndex } from "@fncts/base/typeclass/FilterableWithIndex";
import type { TraversableWithIndex } from "@fncts/base/typeclass/TraversableWithIndex";
import type { Witherable } from "@fncts/base/typeclass/Witherable";

/**
 * @@ type fncts.WitherableWithIndex
 * @@ derive nominal
 */
export interface WitherableWithIndex<F extends Kind<Out<_>>, K>
  extends FilterableWithIndex<F, K>, TraversableWithIndex<F, K>, Witherable<F> {
  readonly witherWithIndex: <G extends Kind<Out<_>>, A, B>(
    wa: F<A>,
    f: (k: K, a: A) => G<Maybe<B>>,
    /** @@ auto */ G: Applicative<G>,
  ) => G<F<B>>;
  readonly wiltWithIndex: <G extends Kind<Out<_>>, A, B, B2>(
    wa: F<A>,
    f: (k: K, a: A) => G<Either<B, B2>>,
    /** @@ auto */ G: Applicative<G>,
  ) => G<readonly [F<B>, F<B2>]>;
}

/**
 * @@ type fncts.WitherableWithIndexOps
 */
export interface WitherableWithIndexOps {}

export const WitherableWithIndex: WitherableWithIndexOps = {};

export function filterWithIndexA<F extends Kind<Out<_>>, G extends Kind<Out<_>>, K, A>(
  fa: F<A>,
  p: (i: K, a: A) => G<boolean>,
  /** @@ auto */ F: WitherableWithIndex<F, K>,
  /** @@ auto */ G: Applicative<G>,
): G<F<A>> {
  return F.witherWithIndex(fa, (i, a) => G.map(p(i, a), (bb) => (bb ? Just(a) : Nothing())), G);
}
