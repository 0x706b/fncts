import type * as P from "@fncts/base/typeclass";

import { repleteLeft, repleteRight } from "@fncts/base/data/DatumEither/api";

/**
 * @@ static fncts.DatumEitherOps MonadExcept
 * @@ implicit
 */
export const MonadExcept: P.MonadExcept<DatumEither> = {
  map: (fa, f) => fa.map(f),
  zip: (fa, fb) => fa.zip(fb),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
  pure: repleteRight,
  flatMap: (fa, f) => fa.flatMap(f),
  fail: repleteLeft,
  catchAll: <E, A, E1, B>(fa: Datum<Either<E, A>>, f: (e: E) => DatumEither<E1, B>): DatumEither<E1, A | B> =>
    fa.flatMap((either) => either.match(f, (a) => repleteRight<E1, A | B>(a))),
};
