import type { Assertion } from "../Assertion/definition.js";
import type { FreeBooleanAlgebraIO } from "../FreeBooleanAlgebraIO.js";

import { AssertionData } from "@fncts/test/data/AssertionData";

import { AssertionMeta } from "../../data/AssertionMeta.js";
import { AssertionValue } from "../../data/AssertionValue.js";
import { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";
import { Render } from "../../data/Render.js";
import { RenderParam } from "../../data/RenderParam.js";
import { AssertionIO } from "./definition.js";

/**
 * @@ pipeable fncts.test.AssertionIO and
 * @@ pipeable-operator fncts.test.AssertionIO &&
 */
export function and<A>(that: AssertionIO<A>) {
  return (self: AssertionIO<A>): AssertionIO<A> => {
    return new AssertionIO(
      Render.infix(RenderParam(self), "&&", RenderParam(that)),
      (actual) => self.runIO(actual) && that.runIO(actual),
      AssertionMeta.combinator("&&", self, that),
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
      AssertionMeta.combinator("||", self, that),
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
          AssertionMeta.label(self, label),
        ),
    );
    return labeled.value;
  };
}

/**
 * @@ static fncts.test.AssertionIOOps direct
 */
export function assertionDirect<A>(
  name: string,
  params: ReadonlyArray<RenderParam>,
  run: (actual: A) => FreeBooleanAlgebraIO<never, never, AssertionValue<A>>,
  meta?: AssertionMeta,
): AssertionIO<A> {
  return new AssertionIO(Render.fn(name, Conc.single(Conc.from(params))), run, meta);
}
