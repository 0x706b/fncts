import type * as P from "@fncts/base/typeclass";

import { now } from "@fncts/base/control/Eval/constructors";

/**
 * @@ static fncts.control.EvalOps Functor
 * @@ implicit
 */
export const Functor: P.Functor<Eval> = {
  map: (fa, f) => fa.map(f),
};

/**
 * @@ static fncts.control.EvalOps Apply
 * @@ implicit
 */
export const Apply: P.Apply<Eval> = {
  ...Functor,
  zip: (fa, fb) => fa.zip(fb),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
};

/**
 * @@ static fncts.control.EvalOps Applicative
 * @@ implicit
 */
export const Applicative: P.Applicative<Eval> = {
  ...Apply,
  pure: now,
};
