import * as P from "@fncts/base/typeclass";
import { isBigInt } from "@fncts/base/util/predicates";

/**
 * @@ static fncts.BigIntOps Guard
 * @@ static fncts.GuardOps bigint
 * @@ implicit
 */
export const Guard: P.Guard<bigint> = P.Guard(isBigInt);
