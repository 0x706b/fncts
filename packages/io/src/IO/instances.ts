import type * as P from "@fncts/base/typeclass";

import { failNow, succeedNow } from "./api.js";

/**
 * @@ static fncts.io.IOOps MonadExcept
 * @@ implicit
 */
export const MonadExcept: P.MonadExcept<IO<Forall, _, _>> = {
  map: (fa, f) => fa.map(f),
  zip: (fa, fb) => fa.zipWith(fb, (a, b) => Zipped(a, b)),
  zipWith: (fa, fb, f) => fa.zipWith(fb, f),
  pure: succeedNow,
  flatMap: (fa, f) => fa.flatMap(f),
  fail: failNow,
  catchAll: (fa, f) => fa.catchAll(f),
};
