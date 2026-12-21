import type { Functor } from "@fncts/base/typeclass/Functor";

/**
 * @@ type fncts.FunctorWithIndex
 * @@ derive nominal
 */
export interface FunctorWithIndex<F extends Kind<Out<_>>, K> extends Functor<F> {
  readonly mapWithIndex: <A, B>(fa: F<A>, f: (i: K, a: A) => B) => F<B>;
}

/**
 * @@ type fncts.FunctorWithIndexOps
 */
export interface FunctorWithIndexOps {}

export const FunctorWithIndex: FunctorWithIndexOps = {};
