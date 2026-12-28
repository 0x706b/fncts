import type { Assertion } from "../Assertion/definition.js";
import type { FreeBooleanAlgebraIO } from "../FreeBooleanAlgebraIO.js";

import { AssertionData } from "@fncts/test/data/AssertionData";

import { AssertionAnnotation } from "../../data/AssertionAnnotation.js";
import { AssertionAnnotationMap } from "../../data/AssertionAnnotationMap.js";
import { AssertionValue } from "../../data/AssertionValue.js";
import { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";
import { Render } from "../../data/Render.js";
import { RenderParam } from "../../data/RenderParam.js";
import { AssertionIO } from "./definition.js";
import { rewriteAnnotatedResult } from "./internal.js";

/**
 * @@ fluent fncts.test.AssertionIO and
 * @@ operator fncts.test.AssertionIO &&
 */
export function and<A>(self: AssertionIO<A>, that: AssertionIO<A>): AssertionIO<A> {
  return new AssertionIO(
    Render.infix(RenderParam(self), "&&", RenderParam(that)),
    (actual) => self.runIO(actual) && that.runIO(actual),
    AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Combinator, { op: "&&", left: self, right: that }),
  );
}

/**
 * @@ fluent fncts.test.AssertionIO or
 * @@ operator fncts.test.AssertionIO ||
 */
export function or<A>(self: AssertionIO<A>, that: AssertionIO<A>): AssertionIO<A> {
  return new AssertionIO(
    Render.infix(RenderParam(self), "||", RenderParam(that)),
    (actual) => self.runIO(actual) || that.runIO(actual),
    AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Combinator, { op: "||", left: self, right: that }),
  );
}

/**
 * @@ fluent fncts.test.AssertionIO label
 */
export function label<A>(self: AssertionIO<A>, label: string): AssertionIO<A> {
  const labeled: LazyValue<AssertionIO<A>> = LazyValue(
    () =>
      new AssertionIO(
        Render.infix(RenderParam(self), ":", RenderParam(label)),
        (actual) =>
          self.runIO(actual).map((innerResult) => {
            const av = new AssertionValue(
              labeled,
              actual,
              LazyValue(() => innerResult),
            );
            return innerResult.isSuccess ? FreeBooleanAlgebra.success(av) : FreeBooleanAlgebra.failure(av);
          }),
        AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Label, { inner: self, label }),
      ),
  );
  return labeled.value;
}

/**
 * This function returns a new `AssertionIO` with `key` set to `value`.
 * It keeps effectful execution and lazily rewrites self-referential result frames so they point to the new assertion.
 *
 * @@ fluent fncts.test.AssertionIO annotate
 */
export function annotate<A, V>(self: AssertionIO<A>, key: AssertionAnnotation<V>, value: V): AssertionIO<A> {
  const annotated: LazyValue<AssertionIO<A>> = LazyValue(
    () =>
      new AssertionIO(
        self.render,
        (actual) => self.runIO(actual).map((result) => rewriteAnnotatedResult(self, annotated, result)),
        self.annotations.annotate(key, value),
      ),
  );
  return annotated.value;
}

/**
 * @@ static fncts.test.AssertionIOOps direct
 */
export function assertionDirect<A>(
  name: string,
  params: ReadonlyArray<RenderParam>,
  run: (actual: A) => FreeBooleanAlgebraIO<never, never, AssertionValue<A>>,
  annotations?: AssertionAnnotationMap,
): AssertionIO<A> {
  return new AssertionIO(Render.fn(name, Conc.single(Conc.from(params))), run, annotations);
}
