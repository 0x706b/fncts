import type { Functor } from "@fncts/base/typeclass/Functor";

/**
 * @@ type fncts.Alt
 * @@ derive nominal
 */
export interface Alt<F extends Kind<Out<_>>> extends Functor<F> {
  readonly alt: <A>(fa: F<A>, that: Lazy<F<A>>) => F<A>;
}

/**
 * @@ type fncts.AltOps
 */
export interface AltOps {}

export const Alt: AltOps = {};

/**
 * @@ static fncts.AltOps alt
 * @@ fluent global alt
 */
export function alt<F extends Kind<Out<_>>, A>(self: F<A>, that: Lazy<F<A>>, /** @@ auto */ F: Alt<F>): F<A> {
  return F.alt(self, that);
}
