import type * as P from "@fncts/base/typeclass";

import { fail, failCause, succeed } from "./constructors.js";

/**
 * @@ static fncts.ExitOps MonadExcept
 * @@ implicit
 */
export const MonadExcept: P.MonadExcept<Exit> = {
  map: (fa, f) => fa.map(f),
  zip: <E, A, B>(fa: Exit<E, A>, fb: Exit<E, B>) => fa.zipWith(fb, (a, b) => Zipped(a, b)),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
  pure: succeed,
  flatMap: (fa, f) => fa.flatMap(f),
  fail,
  catchAll: (fa, f) => fa.match((cause) => cause.failureOrCause.match(f, failCause), succeed),
};
