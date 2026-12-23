/**
 * @@ type fncts.Eq
 */
export interface Eq<A> {
  readonly equals: (y: A) => (x: A) => boolean;
}

/**
 * @@ type fncts.EqOps
 */
export interface EqOps {}

export const Eq: EqOps = {};

/**
 * @@ static fncts.EqOps __call
 */
export function makeEq<A>(E: Eq<A>): Eq<A> {
  return E;
}
