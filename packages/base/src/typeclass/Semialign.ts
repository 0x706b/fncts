import type { Functor } from "@fncts/base/typeclass/Functor";
import type { Semigroup } from "@fncts/base/typeclass/Semigroup";

import { identity, tuple } from "@fncts/base/data/function";

/**
 * @@ type fncts.Semialign
 * @@ derive nominal
 */
export interface Semialign<F extends Kind<Out<_>>> extends Functor<F> {
  readonly alignWith: <A, B, C>(fa: F<A>, fb: F<B>, f: (th: These<A, B>) => C) => F<C>;
}

/**
 * @@ type fncts.SemialignOps
 */
export interface SemialignOps {}

export const Semialign: SemialignOps = {};

/**
 * @@ static fncts.SemialignOps align
 * @@ fluent global align
 */
export function align<F extends Kind<Out<_>>, A, B>(
  fa: F<A>,
  fb: F<B>,
  /** @@ auto */ F: Semialign<F>,
): F<These<A, B>> {
  return fa.alignWith(fb, identity);
}

/**
 * @@ static fncts.SemialignOps alignWith
 * @@ fluent global alignWith
 */
export function alignWith<F extends Kind<Out<_>>, A, B, C>(
  fa: F<A>,
  fb: F<B>,
  f: (th: These<A, B>) => C,
  /** @@ auto */ F: Semialign<F>,
): F<C> {
  return F.alignWith(fa, fb, f);
}

/**
 * @@ static fncts.SemialignOps alignCombine
 * @@ fluent global alignCombine
 */
export function alignCombine<F extends Kind<Out<_>>, A>(
  self: F<A>,
  that: F<A>,
  /** @@ auto */ F: Semialign<F>,
  /** @@ auto */ S: Semigroup<A>,
): F<A> {
  return self.alignWith(that, (th) => th.match(identity, identity, (a, b) => S.combine(b)(a)));
}

/**
 * @@ static fncts.SemialignOps padZip
 * @@ fluent global padZip
 */
export function padZip<F extends Kind<Out<_>>, A, B>(
  fa: F<A>,
  fb: F<B>,
  /** @@ auto */ F: Semialign<F>,
): F<readonly [Maybe<A>, Maybe<B>]> {
  return fa.padZipWith(fb, identity);
}

/**
 * @@ static fncts.SemialignOps padZipWith
 * @@ fluent global padZipWith
 */
export function padZipWith<F extends Kind<Out<_>>, A, B, D>(
  fa: F<A>,
  fb: F<B>,
  f: (_: readonly [Maybe<A>, Maybe<B>]) => D,
  /** @@ auto */ F: Semialign<F>,
): F<D> {
  return fa.alignWith(fb, (th) =>
    th.match(
      (a) => f([Just(a), Nothing()]),
      (b) => f([Nothing(), Just(b)]),
      (a, b) => f([Just(a), Just(b)]),
    ),
  );
}

/**
 * @@ static fncts.SemialignOps zipAll
 * @@ fluent global zipAll
 */
export function zipAll<F extends Kind<Out<_>>, A, B>(
  fa: F<A>,
  fb: F<B>,
  a: A,
  b: B,
  /** @@ auto */ F: Semialign<F>,
): F<readonly [A, B]> {
  return fa.alignWith(fb, (th) =>
    th.match(
      (x) => [x, b],
      (x) => [a, x],
      tuple,
    ),
  );
}
