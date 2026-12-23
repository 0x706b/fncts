import type { Hash } from "./Hash.js";

import { Eq } from "@fncts/base/data/Eq";

/**
 * @@ type fncts.HashEq
 */
export interface HashEq<A> extends Hash<A>, Eq<A> {}

/**
 * @@ type fncts.HashEqOps
 */
export interface HashEqOps {}

export const HashEq: HashEqOps = {};

/**
 * @@ static fncts.HashEqOps __call
 */
export function makeHashEq<A>(F: HashEq<A>): HashEq<A> {
  return {
    ...Eq(F),
    hash: F.hash,
  };
}

/**
 * @@ static fncts.HashEqOps StructuralStrict
 */
export const StructuralStrict = HashEq({
  hash: Hashable.unknown,
  equals: (y) => (x) => Equatable.strictEquals(x, y),
});

/**
 * @@ static fncts.HashEqOps StructuralDeep
 */
export const StructuralDeep = HashEq({
  hash: Hashable.unknown,
  equals: (y) => (x) => Equatable.deepEquals(x, y),
});
