import type * as P from "../../typeclass.js";

import { Const } from "@fncts/base/data/Const/definition";

/**
 * @@ static fncts.ConstOps Functor
 * @@ implicit
 */
export const Functor: P.Functor<Const<Forall, _>> = {
  map: (fa, f) => fa.map(f),
};

/**
 * @@ static fncts.ConstOps getApplicative
 */
export function getApplicative<E>(M: P.Monoid<E>): P.Applicative<Const<E, _>> {
  return {
    ...getApply(M),
    pure: <A>() => Const<E, A>(M.nat),
  };
}

/**
 * @@ static fncts.ConstOps getApply
 */
export function getApply<E>(S: P.Semigroup<E>): P.Apply<Const<E, _>> {
  return {
    map: (fa, f) => fa.map(f),
    zip: (self, that) => Const(S.combine(that.getConst)(self.getConst)),
    zipWith: (self, that, _f) => Const(S.combine(that.getConst)(self.getConst)),
  };
}
