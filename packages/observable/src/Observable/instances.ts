import type * as P from "@fncts/base/typeclass";

import { fail, failCause, single } from "./api.js";

/**
 * @@ static fncts.observable.ObservableOps MonadExcept
 * @@ implicit
 */
export const MonadExcept: P.MonadExcept<Observable<Forall, _, _>> = {
  map: (fa, f) => fa.map(f),
  zip: (fa, fb) => fa.zipWith(fb, (a, b) => Zipped(a, b)),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
  pure: single,
  flatMap: (fa, f) => fa.concatMap(f),
  fail,
  catchAll: <R, E, A, E1, B>(fa: Observable<R, E, A>, f: (e: E) => Observable<R, E1, B>): Observable<R, E1, A | B> =>
    fa.catchAllCause((cause) => cause.failureOrCause.match((e): Observable<R, E1, B> => f(e), failCause)),
};
