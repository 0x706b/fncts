import type * as P from "@fncts/base/typeclass";

import { replete } from "@fncts/base/data/Datum/api";

/**
 * @@ static fncts.DatumOps Functor
 * @@ implicit
 */
export const Functor: P.Functor<Datum> = {
  map: (fa, f) => fa.map(f),
};

/**
 * @@ static fncts.DatumOps Semimonoidal
 * @@ implicit
 */
export const Semimonoidal: P.Semimonoidal<Datum> = {
  zip: (fa, fb) => fa.zip(fb),
};

/**
 * @@ static fncts.DatumOps Apply
 * @@ implicit
 */
export const Apply: P.Apply<Datum> = {
  ...Functor,
  ...Semimonoidal,
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
};

/**
 * @@ static fncts.DatumOps Applicative
 * @@ implicit
 */
export const Applicative: P.Applicative<Datum> = {
  ...Apply,
  pure: replete,
};

/**
 * @@ static fncts.DatumOps Monad
 * @@ implicit
 */
export const Monad: P.Monad<Datum> = {
  ...Applicative,
  flatMap: (fa, f) => fa.flatMap(f),
};
