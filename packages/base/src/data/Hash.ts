export interface Hash<A> {
  readonly hash: (a: A) => number;
}

/**
 * @@ type fncts.Hash
 */
export interface HashOps {}

export const Hash: HashOps = {};

/**
 * @@ static fncts.Hash __call
 */
export function mkHash<A>(F: Hash<A>): Hash<A> {
  return F;
}
