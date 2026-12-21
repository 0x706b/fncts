import type * as P from "../../typeclass.js";

import { pure } from "./api.js";

/**
 * @@ static fncts.IdentityOps Functor
 * @@ implicit
 */
export const Functor: P.Functor<Identity> = {
  map: (fa, f) => fa.map(f),
};

/**
 * @@ static fncts.IdentityOps Apply
 * @@ implicit
 */
export const Apply: P.Apply<Identity> = {
  ...Functor,
  zip: (fa, fb) => fa.zip(fb),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
};

/**
 * @@ static fncts.IdentityOps Applicative
 * @@ implicit
 */
export const Applicative: P.Applicative<Identity> = {
  ...Apply,
  pure,
};
