import type { FailureDetails } from "./FailureDetails.js";
import type { GenFailureDetails } from "./GenFailureDetails.js";

import { isObject } from "@fncts/base/util/predicates";

export const FailureDetailsResultTypeId = Symbol.for("fncts.test.data.FailureDetailsResult");
export type FailureDetailsResultTypeId = typeof FailureDetailsResultTypeId;

export class FailureDetailsResult {
  readonly [FailureDetailsResultTypeId]: FailureDetailsResultTypeId = FailureDetailsResultTypeId;
  constructor(
    readonly failureDetails: FailureDetails,
    readonly genFailureDetails: Maybe<GenFailureDetails> = Nothing(),
  ) {}
}

export function isFailureDetailsResult(u: unknown): u is FailureDetailsResult {
  return isObject(u) && FailureDetailsResultTypeId in u;
}

/**
 * @@ type fncts.test.data.AssertionResult
 */
export type AssertionResult = FailureDetailsResult;

/**
 * @@ type fncts.test.data.AssertionResultOps
 */
export interface AssertionResultOps {}

export const AssertionResult: AssertionResultOps = {};

/**
 * @@ static fncts.test.data.AssertionResultOps FailureDetailsResult
 */
export function failureDetailsResult(
  failureDetails: FailureDetails,
  genFailureDetails: Maybe<GenFailureDetails> = Nothing(),
): AssertionResult {
  return new FailureDetailsResult(failureDetails, genFailureDetails);
}
