import type { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";

/**
 * @@ type fncts.test.FreeBooleanAlgebraIO
 */
export type FreeBooleanAlgebraIO<R, E, A> = IO<R, E, FreeBooleanAlgebra<A>>;

/**
 * @@ type fncts.test.FreeBooleanAlgebraIOOps
 */
export interface FreeBooleanAlgebraIOOps {}

export const FreeBooleanAlgebraIO: FreeBooleanAlgebraIOOps = {};
