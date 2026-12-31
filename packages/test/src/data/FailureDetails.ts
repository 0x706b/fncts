import type { FailureDetailsResult } from "./AssertionResult.js";
import type { AssertionValue } from "./AssertionValue.js";
import type { FreeBooleanAlgebra } from "./FreeBooleanAlgebra.js";
import type { GenFailureDetails } from "./GenFailureDetails.js";
import type { SourceLocation } from "@fncts/base/data/TraceElement";

import { hasInheritedTypeId } from "@fncts/base/util/predicates";

/**
 * @@ type fncts.test.FreeBooleanAlgebra
 */
export type TestResult = FreeBooleanAlgebra<FailureDetailsResult>;

export function findSourceLocation(ordered: List<AssertionValue<any>>): Maybe<SourceLocation> {
  for (const av of ordered) {
    if (av.sourceLocation.isJust() && av.sourceLocation.value._tag === "SourceLocation") {
      return Just(av.sourceLocation.value);
    }
  }
  return Nothing();
}

export function findExpression(ordered: List<AssertionValue<any>>): Maybe<string> {
  for (const av of ordered) {
    if (av.expression.isJust() && av.expression.value.length > 0) {
      return Just(av.expression.value);
    }
  }
  return Nothing();
}

export const FailureDetailsTypeId = Symbol.for("fncts.test.data.FailureDetails");
export type FailureDetailsTypeId = typeof FailureDetailsTypeId;

export class FailureDetails {
  get [FailureDetailsTypeId](): FailureDetailsTypeId {
    return FailureDetailsTypeId;
  }
  constructor(
    readonly assertion: Cons<AssertionValue<any>>,
    readonly gen: Maybe<GenFailureDetails<any>>,
  ) {}

  get sourceLocation(): Maybe<SourceLocation> {
    return findSourceLocation(this.assertion.reverse);
  }

  get expression(): Maybe<string> {
    return findExpression(this.assertion.reverse);
  }
}

export function isFailureDetails(u: unknown): u is FailureDetails {
  return hasInheritedTypeId(u, FailureDetailsTypeId);
}
