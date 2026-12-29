import type { Alt } from "@fncts/base/typeclass/Alt";
import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { Nil } from "@fncts/base/typeclass/Nil";

/**
 * @@ type fncts.Alternative
 * @@ companion fncts.AlternativeOps
 * @@ derive nominal
 */
export interface Alternative<F extends Kind<Out<_>>> extends Applicative<F>, Nil<F>, Alt<F> {}
