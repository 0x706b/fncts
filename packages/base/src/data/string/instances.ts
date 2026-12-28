import { isString } from "@fncts/base/util/predicates";

import * as P from "../../typeclass.js";

/**
 * @@ static fncts.StringOps Eq
 * @@ implicit
 */
export const Eq: P.Eq<string> = P.Eq({ equals: (x, y) => x === y });

/**
 * @@ static fncts.StringOps Semigroup
 * @@ implicit
 */
export const Semigroup: P.Semigroup<string> = P.Semigroup({ combine: (x, y) => x + y });

/**
 * @@ static fncts.StringOps Monoid
 * @@ implicit
 */
export const Monoid: P.Monoid<string> = P.Monoid({ combine: (x, y) => x + y, nat: "" });

/**
 * @@ static fncts.StringOps Ord
 * @@ implicit
 */
export const Ord: P.Ord<string> = P.Ord({
  ...Eq,
  compare: (x, y) => (x < y ? -1 : x > y ? 1 : 0),
});

/**
 * @@ static fncts.StringOps Guard
 * @@ implicit
 */
export const Guard: P.Guard<string> = P.Guard(isString);
