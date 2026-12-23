import * as P from "@fncts/base/typeclass";
import { isBoolean } from "@fncts/base/util/predicates";

/**
 * @@ static fncts.BooleanOps Guard
 * @@ static fncts.GuardOps boolean
 * @@ implicit
 */
export const Guard: P.Guard<boolean> = P.Guard(isBoolean);
