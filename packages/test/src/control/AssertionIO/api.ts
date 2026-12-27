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
 * @@ pipeable fncts.test.AssertionIO and
 * @@ pipeable-operator fncts.test.AssertionIO &&
 */
export function and<A>(that: AssertionIO<A>) {
  return (self: AssertionIO<A>): AssertionIO<A> => {
    return new AssertionIO(
      Render.infix(RenderParam(self), "&&", RenderParam(that)),
      (actual) => self.runIO(actual) && that.runIO(actual),
      AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Combinator, { op: "&&", left: self, right: that }),
    );
  };
}

/**
 * @@ pipeable fncts.test.AssertionIO or
 * @@ pipeable-operator fncts.test.AssertionIO ||
 */
export function or<A>(that: AssertionIO<A>) {
  return (self: AssertionIO<A>): AssertionIO<A> => {
    return new AssertionIO(
      Render.infix(RenderParam(self), "||", RenderParam(that)),
      (actual) => self.runIO(actual) || that.runIO(actual),
      AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Combinator, { op: "||", left: self, right: that }),
    );
  };
}

/**
 * @@ pipeable fncts.test.AssertionIO label
 */
export function label(label: string) {
  return <A>(self: AssertionIO<A>): AssertionIO<A> => {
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
  };
}

/**
 * This function returns a new `AssertionIO` with `key` set to `value`.
 * It keeps effectful execution and lazily rewrites self-referential result frames so they point to the new assertion.
 *
 * @@ pipeable fncts.test.AssertionIO annotate
 */
export function annotate<V>(key: AssertionAnnotation<V>, value: V) {
  return <A>(self: AssertionIO<A>): AssertionIO<A> => {
    const annotated: LazyValue<AssertionIO<A>> = LazyValue(
      () =>
        new AssertionIO(
          self.render,
          (actual) => self.runIO(actual).map((result) => rewriteAnnotatedResult(self, annotated, result)),
          self.annotations.annotate(key, value),
        ),
    );
    return annotated.value;
  };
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
