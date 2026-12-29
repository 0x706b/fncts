/**
 * @@ type fncts.Ord
 * @@ companion fncts.OrdOps
 */
export interface Ord<A> extends Eq<A> {
  readonly compare: (x: A, y: A) => Ordering;
}

/**
 * @@ static fncts.OrdOps __call
 */
export function makeOrd<A>(O: Ord<A>): Ord<A> {
  return {
    ...Eq(O),
    compare: O.compare,
  };
}
