/**
 * @@ type fncts.Hash
 * @@ companion fncts.HashOps
 */
export interface Hash<A> {
  readonly hash: (a: A) => number;
}

/**
 * @@ static fncts.HashOps __call
 */
export function makeHash<A>(F: Hash<A>): Hash<A> {
  return F;
}
