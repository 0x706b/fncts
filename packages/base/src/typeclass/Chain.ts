import type { Functor } from "@fncts/base/typeclass/Functor";

import { identity } from "@fncts/base/data/function";

/**
 * @@ type fncts.FlatMap
 * @@ derive nominal
 */
export interface FlatMap<F extends Kind<Out<_>>> extends Functor<F> {
  readonly flatMap: <A, B>(fa: F<A>, f: (a: A) => F<B>) => F<B>;
}

/**
 * @@ type fncts.FlatMapOps
 */
export interface FlatMapOps {}

export const FlatMap: FlatMapOps = {};

/**
 * @@ static fncts.FlatMapOps flatMap
 * @@ fluent global flatMap
 */
export function flatMap<F extends Kind<Out<_>>, A, B>(
  self: F<A>,
  f: (a: A) => F<B>,
  /** @@ auto */ F: FlatMap<F>,
): F<B> {
  return F.flatMap(self, f);
}

/**
 * @@ static fncts.FlatMapOps flatten
 * @@ fluent global flatten
 */
export function flatten<F extends Kind<Out<_>>, A>(mma: F<F<A>>, /** @@ auto */ F: FlatMap<F>): F<A> {
  return mma.flatMap(identity);
}

/**
 * @@ static fncts.FlatMapOps tap
 * @@ fluent global tap
 */
export function tap<F extends Kind<Out<_>>, A, B>(fa: F<A>, f: (a: A) => F<B>, /** @@ auto */ F: FlatMap<F>): F<A> {
  return fa.flatMap((a) => f(a).as(a));
}
