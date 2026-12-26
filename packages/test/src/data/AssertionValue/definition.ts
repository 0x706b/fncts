import type { AssertionIO } from "../../control/AssertionIO/definition.js";
import type { FreeBooleanAlgebra } from "../FreeBooleanAlgebra.js";

import { isObject } from "@fncts/base/util/predicates";

export const AssertionValueTypeId = Symbol.for("fncts.test.data.AssertionValue");
export type AssertionValueTypeId = typeof AssertionValueTypeId;

/**
 * @@ type fncts.test.data.AssertionValue
 * @@ companion fncts.test.data.AssertionValueOps
 */
export class AssertionValue<A> {
  readonly [AssertionValueTypeId]: AssertionValueTypeId = AssertionValueTypeId;
  constructor(
    readonly assertion: LazyValue<AssertionIO<A>>,
    readonly value: A,
    readonly result: LazyValue<FreeBooleanAlgebra<AssertionValue<A>>>,
    readonly expression: Maybe<string> = Nothing(),
    readonly sourceLocation: Maybe<TraceElement> = Nothing(),
  ) {}
}

export function isAssertionValue(u: unknown): u is AssertionValue<unknown> {
  return isObject(u) && AssertionValueTypeId in u;
}
