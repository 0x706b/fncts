import type { DatumF } from "./definition.js";
import type * as P from "@fncts/base/typeclass";

import { flatMap, map, replete, zip, zipWith } from "@fncts/base/data/Datum/api";

/**
 * @@ static fncts.DatumOps Functor
 * @@ implicit
 */
export const Functor = HKT.instance<P.Functor<DatumF>>({ map });

/**
 * @@ static fncts.DatumOps Semimonoidal
 * @@ implicit
 */
export const Semimonoidal = HKT.instance<P.Semimonoidal<DatumF>>({ zip });

/**
 * @@ static fncts.DatumOps Apply
 * @@ implicit
 */
export const Apply = HKT.instance<P.Apply<DatumF>>({ map, zip, zipWith });

/**
 * @@ static fncts.DatumOps Applicative
 * @@ implicit
 */
export const Applicative = HKT.instance<P.Applicative<DatumF>>({ map, zip, zipWith, pure: replete });

/**
 * @@ static fncts.DatumOps Monad
 * @@ implicit
 */
export const Monad = HKT.instance<P.Monad<DatumF>>({ map, zip, zipWith, pure: replete, flatMap });
