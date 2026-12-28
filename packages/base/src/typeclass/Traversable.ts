import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { Foldable } from "@fncts/base/typeclass/Foldable";
import type { Functor } from "@fncts/base/typeclass/Functor";

import { identity } from "@fncts/base/data/function";

/**
 * @@ type fncts.Traversable
 * @@ derive nominal
 */
export interface Traversable<F extends Kind<Out<_>>> extends Functor<F>, Foldable<F> {
  readonly traverse: <G extends Kind<Out<_>>, A, B>(
    ta: F<A>,
    f: (a: A) => G<B>,
    /** @@ auto */ G: Applicative<G>,
  ) => G<F<B>>;
}

/**
 * @@ type fncts.TraversableOps
 */
export interface TraversableOps {}

export const Traversable: TraversableOps = {};

/**
 * @@ static fncts.TraversableOps traverse
 * @@ fluent global traverse
 */
export function traverse<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A, B>(
  self: F<A>,
  f: (a: A) => G<B>,
  /** @@ auto */ _: {
    F: Traversable<F>;
    G: Applicative<G>;
  },
): G<F<B>> {
  return _.F.traverse(self, f);
}

/**
 * @@ static fncts.TraversableOps sequence
 * @@ fluent global sequence
 */
export function sequence<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A>(
  ta: F<G<A>>,
  /** @@ auto */ _: {
    F: Traversable<F>;
    G: Applicative<G>;
  },
): G<F<A>> {
  return ta.traverse(identity);
}
