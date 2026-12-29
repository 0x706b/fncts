/**
 * @@ type fncts.Eq
 * @@ companion fncts.EqOps
 */
export interface Eq<A> {
  readonly equals: (x: A, y: A) => boolean;
}

/**
 * @@ static fncts.EqOps __call
 */
export function makeEq<A>(E: Eq<A>): Eq<A> {
  return E;
}
