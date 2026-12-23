import type { EvalF } from "@fncts/base/control/Eval/definition";
import type * as P from "@fncts/base/typeclass";

import { map, zip, zipWith } from "@fncts/base/control/Eval/api";
import { now } from "@fncts/base/control/Eval/constructors";

/**
 * @@ static fncts.control.EvalOps Functor
 * @@ implicit
 */
export const Functor = HKT.instance<P.Functor<EvalF>>({
  map,
});

/**
 * @@ static fncts.control.EvalOps Apply
 * @@ implicit
 */
export const Apply = HKT.instance<P.Apply<EvalF>>({
  map,
  zip,
  zipWith,
});

/**
 * @@ static fncts.control.EvalOps Applicative
 * @@ implicit
 */
export const Applicative = HKT.instance<P.Applicative<EvalF>>({
  ...Apply,
  pure: now,
});
