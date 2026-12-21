/**
 * @@ type fncts.Functor
 * @@ derive nominal
 */
export interface Functor<F extends Kind<Out<_>>> {
  readonly map: <A, B>(fa: F<A>, f: (a: A) => B) => F<B>;
}

/**
 * @@ type fncts.FunctorOps
 */
export interface FunctorOps {}

export const Functor: FunctorOps = {};

/**
 * @@ static fncts.FunctorOps map
 * @@ fluent global map
 */
export function map<F extends Kind<Out<_>>, A, B>(self: F<A>, f: (a: A) => B, /** @@ auto */ F: Functor<F>): F<B> {
  return F.map(self, f);
}

/**
 * @@ fluent global as
 * @@ static fncts.FunctorOps as
 */
export function as<F extends Kind<Out<_>>, A, B>(fa: F<A>, b: Lazy<B>, /** @@ auto */ F: Functor<F>): F<B> {
  return fa.map(() => b());
}
