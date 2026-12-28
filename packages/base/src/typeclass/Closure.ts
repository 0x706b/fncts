/**
 * @@ type fncts.Closure
 */
export interface Closure<A> {
  readonly combine: (x: A, y: A) => A;
}

/**
 * @@ type fncts.ClosureOps
 */
export interface ClosureOps {}

export const Closure: ClosureOps = {};

/**
 * @@ static fncts.ClosureOps __call
 */
export function makeClosure<A>(F: Closure<A>): Closure<A> {
  return F;
}
