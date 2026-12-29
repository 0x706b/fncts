import type { Apply } from "@fncts/base/typeclass/Apply";
import type { Pointed } from "@fncts/base/typeclass/Pointed";

/**
 * @@ type fncts.Applicative
 * @@ companion fncts.ApplicativeOps
 * @@ derive nominal
 */
export interface Applicative<F extends Kind<Out<_>>> extends Apply<F>, Pointed<F> {}
