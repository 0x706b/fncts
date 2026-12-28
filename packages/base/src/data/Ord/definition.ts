/**
 * @@ type fncts.Ord
 */
export interface Ord<A> extends Eq<A> {
  readonly compare: (x: A, y: A) => Ordering;
}

/**
 * @@ type fncts.OrdOps
 */
export interface OrdOps {}

export const Ord: OrdOps = {};

/**
 * @@ static fncts.OrdOps __call
 */
export function makeOrd<A>(O: Ord<A>): Ord<A> {
  return {
    ...Eq(O),
    compare: O.compare,
  };
}
