import type { Closure } from "@fncts/base/typeclass/Closure";

import { makeClosure } from "@fncts/base/typeclass/Closure";

/**
 * @@ type fncts.Semigroup
 * @@ companion fncts.SemigroupOps
 */
export interface Semigroup<A> extends Closure<A> {}

/**
 * @@ static fncts.SemigroupOps __call
 */
export const makeSemigroup = makeClosure;
