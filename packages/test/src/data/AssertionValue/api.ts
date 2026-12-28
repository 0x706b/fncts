import { show } from "@fncts/base/data/Showable";

import { AssertionValue } from "./definition.js";

/**
 * @@ fluent fncts.test.data.AssertionValue label
 */
export function label<A>(self: AssertionValue<A>, string: string): AssertionValue<A> {
  return new AssertionValue(
    LazyValue(() => self.assertion.value.label(string)),
    self.value,
    self.result,
    self.expression,
    self.sourceLocation,
  );
}

/**
 * @@ fluent fncts.test.data.AssertionValue isSameAssertionAs
 */
export function isSameAssertionAs<A>(self: AssertionValue<A>, that: AssertionValue<A>): boolean {
  return self.assertion.value === that.assertion.value;
}

/**
 * @@ fluent fncts.test.data.AssertionValue showValue
 */
export function showValue<A>(self: AssertionValue<A>, offset = 0): string {
  return show(self.value, { indentationLevel: offset });
}

/**
 * @@ getter fncts.test.data.AssertionValue printAssertion
 */
export function printAssertion<A>(self: AssertionValue<A>): string {
  return self.assertion.value.rendered;
}

/**
 * @@ fluent fncts.test.data.AssertionValue withContext
 */
export function withContext<A>(
  self: AssertionValue<A>,
  expr: Maybe<string>,
  sourceLocation: Maybe<TraceElement>,
): AssertionValue<A> {
  return new AssertionValue(self.assertion, self.value, self.result, expr, sourceLocation);
}
