import type { Closure } from "@fncts/base/typeclass/Closure";

import { makeClosure } from "@fncts/base/typeclass/Closure";

/**
 * @@ type fncts.Semigroup
 */
export interface Semigroup<A> extends Closure<A> {}

/**
 * @@ type fncts.SemigroupOps
 */
export interface SemigroupOps {}

export const Semigroup: SemigroupOps = {};

/**
 * @@ static fncts.SemigroupOps __call
 */
export const makeSemigroup = makeClosure;
