import type { Applicative } from "@fncts/base/typeclass/Applicative";
import type { FlatMap } from "@fncts/base/typeclass/Chain";

/**
 * @@ type fncts.Monad
 * @@ derive nominal
 */
export interface Monad<F extends Kind<Out<_>>> extends Applicative<F>, FlatMap<F> {}

/**
 * @@ type fncts.MonadOps
 */
export interface MonadOps {}

export const Monad: MonadOps = {};
