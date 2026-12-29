import { Semigroup } from "@fncts/base/typeclass/Semigroup/definition";

/**
 * @@ static fncts.SemigroupOps min
 */
export function min<A>(O: Ord<A>): Semigroup<A> {
  return Semigroup({
    combine: (x, y) => O.min(x, y),
  });
}

/**
 * @@ static fncts.SemigroupOps max
 */
export function max<A>(O: Ord<A>): Semigroup<A> {
  return Semigroup({
    combine: (x, y) => O.max(x, y),
  });
}
