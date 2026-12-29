/**
 * @@ type fncts.Closure
 * @@ companion fncts.ClosureOps
 */
export interface Closure<A> {
  readonly combine: (x: A, y: A) => A;
}

/**
 * @@ static fncts.ClosureOps __call
 */
export function makeClosure<A>(F: Closure<A>): Closure<A> {
  return F;
}
