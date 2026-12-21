import type { ApplicativeExcept } from "@fncts/base/typeclass/ApplicativeExcept";
import type { Monad } from "@fncts/base/typeclass/Monad";

/**
 * @@ type fncts.MonadExcept
 * @@ derive nominal
 */
export interface MonadExcept<F extends Kind<Out<_>, Out<_>>> extends Monad<F<Forall, _>>, ApplicativeExcept<F> {}

/**
 * @@ type fncts.MonadExceptOps
 */
export interface MonadExceptOps {}

export const MonadExcept: MonadExceptOps = {};

/**
 * @@ static fncts.MonadExceptOps absolve
 * @@ fluent global absolve
 */
export function absolve<F extends Kind<Out<_>, Out<_>>, E, E1, A>(
  fa: F<E, Either<E1, A>>,
  /** @@ auto */ F: MonadExcept<F>,
): F<E | E1, A> {
  return fa.flatMap((r) =>
    r.match(
      (e) => F.fail(e),
      (a) => F.pure(a),
    ),
  );
}
