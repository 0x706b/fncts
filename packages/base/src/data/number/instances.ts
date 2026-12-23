import { EQ, GT, LT } from "@fncts/base/data/Ordering";
import { isNumber } from "@fncts/base/util/predicates";

import * as P from "../../typeclass.js";

/**
 * @@ static fncts.NumberOps MonoidSum
 */
export const MonoidSum = P.Monoid<number>({
  combine: (x) => (y) => x + y,
  nat: 0,
});

/**
 * @@ static fncts.NumberOps Eq
 * @@ implicit
 */
export const Eq: P.Eq<number> = P.Eq({ equals: (y) => (x) => x === y });

/**
 * @@ static fncts.NumberOps Ord
 * @@ implicit
 */
export const Ord: P.Ord<number> = P.Ord({
  compare: (y) => (x) => (x < y ? LT : x > y ? GT : EQ),
  equals: (y) => (x) => x === y,
});

/**
 * @@ static fncts.NumberOps Guard
 * @@ static fncts.GuardOps number
 */
export const Guard: P.Guard<number> = P.Guard(isNumber);
