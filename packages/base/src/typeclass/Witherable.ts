import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { Filterable } from "@fncts/base/typeclass/Filterable";
import type { Traversable } from "@fncts/base/typeclass/Traversable";

/**
 * @@ type fncts.Witherable
 * @@ derive nominal
 */
export interface Witherable<F extends Kind<Out<_>>> extends Filterable<F>, Traversable<F> {
  readonly wither: <G extends Kind<Out<_>>, A, B>(
    wa: F<A>,
    f: (a: A) => G<Maybe<B>>,
    /** @@ auto */ G: Applicative<G>,
  ) => G<F<B>>;
  readonly wilt: <G extends Kind<Out<_>>, A, B, B1>(
    wa: F<A>,
    f: (a: A) => G<Either<B, B1>>,
    /** @@ auto */ G: Applicative<G>,
  ) => G<readonly [F<B>, F<B1>]>;
}

/**
 * @@ type fncts.WitherableOps
 */
export interface WitherableOps {}

export const Witherable: WitherableOps = {};

/**
 * @@ static fncts.WitherableOps wither
 * @@ fluent global wither
 */
export function wither<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A, B>(
  self: F<A>,
  f: (a: A) => G<Maybe<B>>,
  /** @@ auto */ F: Witherable<F>,
  /** @@ auto */ G: Applicative<G>,
): G<F<B>> {
  return F.wither(self, f, G);
}

/**
 * @@ static fncts.WitherableOps wilt
 * @@ fluent global wilt
 */
export function wilt<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A, B, B1>(
  self: F<A>,
  f: (a: A) => G<Either<B, B1>>,
  /** @@ auto */ F: Witherable<F>,
  /** @@ auto */ G: Applicative<G>,
): G<readonly [F<B>, F<B1>]> {
  return F.wilt(self, f, G);
}

/**
 * @@ static fncts.WitherableOps filterA
 */
export function filterA<F extends Kind<Out<_>>, G extends Kind<Out<_>>, A>(
  fa: F<A>,
  p: (a: A) => G<boolean>,
  /** @@ auto */ F: Witherable<F>,
  /** @@ auto */ G: Applicative<G>,
): G<F<A>> {
  return fa.wither((a) => p(a).map((keep) => (keep ? Just(a) : Nothing())));
}
