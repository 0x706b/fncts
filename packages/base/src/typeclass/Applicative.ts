import type { Apply } from "@fncts/base/typeclass/Apply";
import type { Pointed } from "@fncts/base/typeclass/Pointed";

/**
 * @@ type fncts.Applicative
 * @@ derive nominal
 */
export interface Applicative<F extends Kind<Out<_>>> extends Apply<F>, Pointed<F> {}

/**
 * @@ type fncts.ApplicativeOps
 */
export interface ApplicativeOps {}

export const Applicative: ApplicativeOps = {};
