import type { ParseOptions } from "@fncts/schema/AST";
import type { TestResult } from "@fncts/test/data/FailureDetails";

import { assert } from "@fncts/test/api";
import { Assertion, deepEqualTo, isLeft, isRight } from "@fncts/test/control/Assertion";

function toAssertion<A>(expected: A | Assertion<A>): Assertion<A> {
  return expected instanceof Assertion ? expected : deepEqualTo(expected);
}

export function expectDecodeSuccess<A>(
  self: Schema<A>,
  input: unknown,
  output: unknown,
  options?: ParseOptions,
  __tsplusTrace?: string,
): TestResult {
  return assert(self.decode(input, options), isRight(toAssertion(output)) as Assertion<any>, __tsplusTrace);
}

export function expectDecodeFailure<A>(
  self: Schema<A>,
  input: unknown,
  expected: ParseError | Assertion<unknown>,
  options?: ParseOptions,
  __tsplusTrace?: string,
): TestResult {
  return assert(self.decode(input, options), isLeft(toAssertion(expected)) as Assertion<any>, __tsplusTrace);
}

export function expectEncodeSuccess<A>(
  self: Schema<A>,
  input: unknown,
  output: unknown,
  options?: ParseOptions,
  __tsplusTrace?: string,
): TestResult {
  return assert(self.encode(input as A, options), isRight(toAssertion(output)), __tsplusTrace);
}

export function expectEncodeFailure<A>(
  self: Schema<A>,
  input: unknown,
  expected: ParseError | Assertion<unknown>,
  options?: ParseOptions,
  __tsplusTrace?: string,
): TestResult {
  return assert(self.encode(input as A, options), isLeft(toAssertion(expected)) as Assertion<any>, __tsplusTrace);
}
