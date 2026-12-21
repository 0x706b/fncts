import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { Fail } from "@fncts/base/typeclass/Fail";

import { identity } from "@fncts/base/data/function";

/**
 * @@ type fncts.ApplicativeExcept
 * @@ derive nominal
 */
export interface ApplicativeExcept<F extends Kind<Out<_>, Out<_>>> extends Applicative<F<Forall, _>>, Fail<F> {
  readonly catchAll: <E, A, E1, B>(fa: F<E, A>, f: (e: E) => F<E1, B>) => F<E1, A | B>;
}

/**
 * @@ type fncts.ApplicativeExceptOps
 */
export interface ApplicativeExceptOps {}

export const ApplicativeExcept: ApplicativeExceptOps = {};

/**
 * @@ static fncts.ApplicativeExceptOps catchAll
 * @@ fluent global catchAll
 */
export function catchAll<F extends Kind<Out<_>, Out<_>>, E, A, E1, B>(
  self: F<E, A>,
  f: (e: E) => F<E1, B>,
  /** @@ auto */ F: ApplicativeExcept<F>,
): F<E1, A | B> {
  return F.catchAll(self, f);
}

/**
 * @@ static fncts.ApplicativeExceptOps catchJust
 * @@ fluent global catchJust
 */
export function catchJust<F extends Kind<Out<_>, Out<_>>, E, A, E1 = never, B = never>(
  fa: F<E, A>,
  f: (e: E) => Maybe<F<E1, B>>,
  /** @@ auto */ F: ApplicativeExcept<F>,
): F<E | E1, A | B> {
  return fa.catchAll((e) => f(e).match(() => F.fail(e), identity));
}

/**
 * @@ static fncts.ApplicativeExceptOps either
 * @@ fluent global either
 */
export function either<F extends Kind<Out<_>, Out<_>>, E, A>(
  fa: F<E, A>,
  /** @@ auto */ F: ApplicativeExcept<F>,
): F<never, Either<E, A>> {
  return fa.map((a) => Either.right(a)).catchAll((e) => F.pure(Either.left(e)));
}
