import type * as P from "../../typeclass.js";
import type { PureF } from "./definition.js";

import { map, succeedNow, zip, zipWith } from "./api.js";
/**
 * @@ static fncts.control.PureOps Applicative
 * @@ implicit
 */
export const Applicative = HKT.instance<P.Applicative<PureF>>({
  map,
  zip,
  zipWith,
  pure: succeedNow,
});
