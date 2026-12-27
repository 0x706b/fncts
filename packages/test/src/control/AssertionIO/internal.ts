import type { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";
import type { AssertionIO } from "./definition.js";

import { AssertionValue } from "../../data/AssertionValue/definition.js";

/**
 * This helper lazily rewrites each {@link AssertionValue} frame whose assertion is `self` so it references `annotated`.
 * It keeps the tested value, the expression, the source location, and all unrelated child assertions unchanged.
 */
export function rewriteAnnotatedResult<A>(
  self: AssertionIO<A>,
  annotated: LazyValue<AssertionIO<A>>,
  result: FreeBooleanAlgebra<AssertionValue<A>>,
): FreeBooleanAlgebra<AssertionValue<A>> {
  return result.map((av) => {
    if (av.assertion.value !== self) {
      return av;
    }
    return new AssertionValue(
      annotated,
      av.value,
      LazyValue(() => rewriteAnnotatedResult(self, annotated, av.result.value)),
      av.expression,
      av.sourceLocation,
    );
  });
}
