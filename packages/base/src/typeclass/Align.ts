import type { Nil } from "@fncts/base/typeclass/Nil";
import type { Semialign } from "@fncts/base/typeclass/Semialign";

/**
 * @@ type fncts.Align
 * @@ derive nominal
 */
export interface Align<F extends Kind<Out<_>>> extends Semialign<F>, Nil<F> {}

/**
 * @@ type fncts.AlignOps
 */
export interface AlignOps {}

export const Align: AlignOps = {};
