import type * as P from "../../typeclass.js";

import { failNow } from "./api.js";
import { succeedNow } from "./core.js";

/**
 * @@ static fncts.control.PureOps getApplicative
 * @@ implicit
 */
export function getApplicative<S>(): P.Applicative<Pure<Forall, S, S, Forall, Forall, _>> {
  return {
    map: (fa, f) => fa.map(f),
    zip: (fa, fb) => fa.zip(fb),
    zipWith: (fa, fb, f) => fa.zipWith(fb, f),
    pure: succeedNow,
  };
}

/**
 * @@ static fncts.control.PureOps getMonadExcept
 * @@ implicit
 */
export function getMonadExcept<S>(): P.MonadExcept<Pure<Forall, S, S, Forall, _, _>> {
  return {
    map: (fa, f) => fa.map(f),
    zip: (fa, fb) => fa.zip(fb),
    zipWith: (fa, fb, f) => fa.zipWith(fb, f),
    pure: succeedNow,
    flatMap: (fa, f) => fa.flatMap(f),
    fail: failNow,
    catchAll: (fa, f) => fa.catchAll(f),
  };
}
