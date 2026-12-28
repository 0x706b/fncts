import type { Diff } from "@fncts/base/data/Diff";
import type { Eq } from "@fncts/base/typeclass";

import { identity } from "@fncts/base/data/function";

import { AssertionAnnotation } from "../../data/AssertionAnnotation.js";
import { AssertionAnnotationMap } from "../../data/AssertionAnnotationMap.js";
import { AssertionData } from "../../data/AssertionData.js";
import { AssertionValue } from "../../data/AssertionValue.js";
import { FreeBooleanAlgebra } from "../../data/FreeBooleanAlgebra.js";
import { Render } from "../../data/Render.js";
import { RenderParam } from "../../data/RenderParam.js";
import { rewriteAnnotatedResult } from "../AssertionIO/internal.js";
import { Assertion } from "./definition.js";

/**
 * This function returns a new `Assertion` with `key` set to `value`.
 * It keeps synchronous execution and lazily rewrites self-referential result frames so they point to the new assertion.
 *
 * @@ pipeable fncts.test.Assertion annotate
 */
export function annotate<V>(key: AssertionAnnotation<V>, value: V) {
  return <A>(self: Assertion<A>): Assertion<A> => {
    const annotated: LazyValue<Assertion<A>> = LazyValue(
      () =>
        new Assertion(
          self.render,
          (actual) => rewriteAnnotatedResult(self, annotated, self.run(actual)),
          self.annotations.annotate(key, value),
        ),
    );
    return annotated.value;
  };
}

/**
 * @@ pipeable fncts.test.Assertion and
 * @@ pipeable-operator fncts.test.Assertion &&
 */
export function and<A>(that: Assertion<A>) {
  return (self: Assertion<A>): Assertion<A> => {
    return new Assertion(
      Render.infix(RenderParam(self), "&&", RenderParam(that)),
      (actual) => self.run(actual) && that.run(actual),
      AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Combinator, { op: "&&", left: self, right: that }),
    );
  };
}

/**
 * @@ static fncts.test.AssertionOps anything
 */
export const anything: Assertion<any> = Assertion.make("anything", [], () => true);

/**
 * @@ static fncts.test.AssertionOps approximatelyEquals
 */
export function approximatelyEquals(reference: number, tolerance: number): Assertion<number> {
  return Assertion.make("approximatelyEquals", [RenderParam(reference), RenderParam(tolerance)], (actual) => {
    const max = reference + tolerance;
    const min = reference - tolerance;
    return actual >= min && actual <= max;
  });
}

/**
 * @@ static fncts.test.AssertionOps make
 */
export function assertion<A>(
  name: string,
  params: ReadonlyArray<RenderParam>,
  run: (actual: A) => boolean,
  annotations?: AssertionAnnotationMap,
): Assertion<A> {
  const assertion: LazyValue<Assertion<A>> = LazyValue(() => {
    return Assertion.direct(
      name,
      params,
      (actual) => {
        const result: LazyValue<FreeBooleanAlgebra<AssertionValue<A>>> = LazyValue(() => {
          if (run(actual)) {
            return FreeBooleanAlgebra.success(new AssertionValue(assertion, actual, result));
          } else {
            return FreeBooleanAlgebra.failure(new AssertionValue(assertion, actual, result));
          }
        });
        return result.value;
      },
      annotations,
    );
  });
  return assertion.value;
}

/**
 * @@ static fncts.test.AssertionOps direct
 */
export function assertionDirect<A>(
  name: string,
  params: ReadonlyArray<RenderParam>,
  run: (actual: A) => FreeBooleanAlgebra<AssertionValue<A>>,
  annotations?: AssertionAnnotationMap,
): Assertion<A> {
  return new Assertion(Render.fn(name, Conc.single(Conc.from(params))), run, annotations);
}

/**
 * @@ static fncts.test.AssertionOps rec
 */
export function assertionRec<A, B>(
  name: string,
  params: ReadonlyArray<RenderParam>,
  assertion: Assertion<B>,
  get: (a: A) => Maybe<B>,
  orElse: (data: AssertionData<A>) => FreeBooleanAlgebra<AssertionValue<A>> = (_) => _.asFailure,
): Assertion<A> {
  const resultAssertion: LazyValue<Assertion<A>> = LazyValue(() =>
    Assertion.direct(name, params, (a) =>
      get(a).match(
        () => orElse(new AssertionData(a, resultAssertion.value)),
        (b) => {
          const innerResult = assertion.run(b);
          const result: LazyValue<FreeBooleanAlgebra<AssertionValue<any>>> = LazyValue(() => {
            if (innerResult.isSuccess) {
              return FreeBooleanAlgebra.success(new AssertionValue(resultAssertion, a, result));
            } else {
              return FreeBooleanAlgebra.failure(new AssertionValue(LazyValue(assertion), b, LazyValue(innerResult)));
            }
          });
          return result.value;
        },
      ),
    ),
  );
  return resultAssertion.value;
}

export function containsAssertion<A>(assertion: Assertion<A>): Assertion<Iterable<A>> {
  const resultAssertion: LazyValue<Assertion<Iterable<A>>> = LazyValue(() =>
    Assertion.direct("containsAssertion", [RenderParam(assertion)], (ia) => {
      let acc: FreeBooleanAlgebra<AssertionValue<A>> | undefined = undefined;
      for (const a of ia) {
        const innerResult = assertion.run(a);
        if (innerResult.isSuccess) {
          return FreeBooleanAlgebra.success(
            new AssertionValue(
              resultAssertion,
              ia,
              LazyValue(() => innerResult as FreeBooleanAlgebra<AssertionValue<any>>),
            ),
          );
        }
        acc = acc ?? innerResult;
      }
      if (acc === undefined) {
        return new AssertionData(ia, resultAssertion.value).asFailure;
      }
      const failures: FreeBooleanAlgebra<AssertionValue<any>> = acc;
      return FreeBooleanAlgebra.failure(
        new AssertionValue(
          resultAssertion,
          ia,
          LazyValue(() => failures),
        ),
      );
    }),
  );
  return resultAssertion.value;
}

export function contains<A>(element: A, diff?: Diff<A>): Assertion<Iterable<A>> {
  return containsAssertion(deepEqualTo(element, diff));
}

export function containsCause<E>(cause: Cause<E>): Assertion<Cause<E>> {
  return Assertion.make("containsCause", [RenderParam(cause)], (c) => c.contains(cause));
}

export function containsString(element: string): Assertion<string> {
  return Assertion.make("containsString", [RenderParam(element)], (str) => str.includes(element));
}

export function some<A>(assertion: Assertion<A>): Assertion<Iterable<A>> {
  return containsAssertion(assertion);
}

export function fails<E>(assertion: Assertion<E>): Assertion<Exit<any, any>> {
  return Assertion.rec("fails", [RenderParam(assertion)], assertion, (exit) =>
    exit.match(
      (cause) => cause.failures.head,
      () => Nothing(),
    ),
  );
}

/**
 * @@ getter fncts.test.Assertion every
 */
export function every<A>(assertion: Assertion<A>): Assertion<Iterable<A>> {
  return Assertion.rec(
    "every",
    [RenderParam(assertion)],
    assertion,
    (ia) => ia.find((a) => !assertion.test(a)),
    (data) => data.asSuccess,
  );
}

export function halts(assertion: Assertion<any>): Assertion<Exit<any, any>> {
  return Assertion.rec("halts", [RenderParam(assertion)], assertion, (exit) =>
    exit.match(
      (c) => c.haltMaybe,
      () => Nothing(),
    ),
  );
}

export function strictNotEqualTo(expected: unknown): Assertion<unknown> {
  return strictEqualTo(expected).invert;
}

/** @@ static fncts.test.AssertionOps equality */
export function equality<A>(name: string, expected: A, run: (actual: A) => boolean, diff?: Diff<A>): Assertion<A> {
  return Assertion.make(
    name,
    [RenderParam(expected)],
    run,
    AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Equality, { expected, diff }),
  );
}

export function strictEqualTo(expected: unknown): Assertion<unknown> {
  return Assertion.equality("strictEqualTo", expected, (actual) => Equatable.strictEquals(actual, expected));
}

export function deepEqualTo<A>(expected: NoInfer<A>, diff?: Diff<A>): Assertion<A> {
  return Assertion.equality("deepEqualTo", expected, (actual) => Equatable.deepEquals(actual, expected), diff);
}

export function deepNotEqualTo(expected: unknown): Assertion<unknown> {
  return deepEqualTo(expected).invert;
}

export function equals<A>(expected: A, E: Eq<A>, diff?: Diff<A>): Assertion<A> {
  return Assertion.equality("equals", expected, (actual) => E.equals(actual, expected), diff);
}

export const isFalse: Assertion<boolean> = Assertion.make("isFalse", [], (b) => !b);

export const isInterrupted: Assertion<Exit<any, any>> = Assertion.make("isInterrupted", [], (exit) =>
  exit.match(
    (cause) => cause.interrupted,
    () => false,
  ),
);

export const isOnlyInterrupted: Assertion<Exit<any, any>> = Assertion.make("isOnlyInterrupted", [], (exit) =>
  exit.match(
    (cause) => cause.isInterrupt(),
    () => false,
  ),
);

export function isLeft<A>(assertion: Assertion<A>): Assertion<Either<A, any>> {
  return Assertion.rec("isLeft", [RenderParam(assertion)], assertion, (actual) =>
    actual.match(
      (a) => Just(a),
      () => Nothing(),
    ),
  );
}

export function isJust<A>(assertion: Assertion<A>): Assertion<Maybe<A>> {
  return Assertion.rec("isJust", [RenderParam(assertion)], assertion, identity);
}

export const isNothing: Assertion<Maybe<any>> = Assertion.make("isNothing", [], (actual) => actual.isNothing());

export function isRight<A>(assertion: Assertion<A>): Assertion<Either<any, A>> {
  return Assertion.rec("isRight", [RenderParam(assertion)], assertion, (actual) =>
    actual.match(
      () => Nothing(),
      (a) => Just(a),
    ),
  );
}

export const isTrue: Assertion<boolean> = Assertion.make("isTrue", [], identity);

export const isEmpty: Assertion<Iterable<any>> = Assertion.make("isEmpty", [], (actual) => actual.size === 0);

export const isUnit: Assertion<void> = Assertion.make("isUnit", [], (actual) => actual === void 0);

export function isLessThanOrEqualTo(n: number): Assertion<number> {
  return Assertion.make("isLessThanOrEqualTo", [RenderParam(n)], (actual) => actual <= n);
}

export function isGreaterThanOrEqualTo(n: number): Assertion<number> {
  return Assertion.make("isGreaterThanOrEqualTo", [RenderParam(n)], (actual) => actual >= n);
}

/**
 * @@ pipeable fncts.test.Assertion label
 */
export function label(label: string) {
  return <A>(self: Assertion<A>): Assertion<A> => {
    const labeled: LazyValue<Assertion<A>> = LazyValue(
      () =>
        new Assertion(
          Render.infix(RenderParam(self), ":", RenderParam(label)),
          (actual) => {
            const innerResult = self.run(actual);
            const av          = new AssertionValue(
              labeled,
              actual,
              LazyValue(() => innerResult),
            );
            return innerResult.isSuccess ? FreeBooleanAlgebra.success(av) : FreeBooleanAlgebra.failure(av);
          },
          AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Label, { inner: self, label }),
        ),
    );
    return labeled.value;
  };
}

/**
 * @@ getter fncts.test.Assertion invert
 */
export function not<A>(assertion: Assertion<A>): Assertion<A> {
  const negated: LazyValue<Assertion<A>> = LazyValue(() =>
    Assertion.direct(
      "not",
      [RenderParam(assertion)],
      (actual) => {
        const innerResult = assertion.run(actual);
        const av          = new AssertionValue(
          negated,
          actual,
          LazyValue(() => innerResult.invert),
        );
        return innerResult.isSuccess ? FreeBooleanAlgebra.failure(av) : FreeBooleanAlgebra.success(av);
      },
      AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Negation, { inner: assertion }),
    ),
  );
  return negated.value;
}

/**
 * @@ pipeable fncts.test.Assertion or
 * @@ pipeable-operator fncts.test.Assertion ||
 */
export function or<A>(that: Assertion<A>) {
  return (self: Assertion<A>): Assertion<A> => {
    return new Assertion(
      Render.infix(RenderParam(self), "||", RenderParam(that)),
      (actual) => self.run(actual) || that.run(actual),
      AssertionAnnotationMap.empty.annotate(AssertionAnnotation.Combinator, { op: "||", left: self, right: that }),
    );
  };
}

/**
 * @@ getter fncts.test.Assertion succeeds
 */
export function succeeds<A>(assertion: Assertion<A>): Assertion<Exit<any, A>> {
  return Assertion.rec("succeeds", [RenderParam(assertion)], assertion, (exit) =>
    exit.match(
      () => Nothing(),
      (a) => Just(a),
    ),
  );
}

/**
 * @@ pipeable fncts.test.Assertion test
 */
export function test<A>(actual: A) {
  return (self: Assertion<A>): boolean => {
    return self.run(actual).isSuccess;
  };
}

export const completes = Assertion.make("completes", [], () => true);

export function hasSize<A>(assertion: Assertion<number>): Assertion<Iterable<A>> {
  return Assertion.rec("hasSize", [RenderParam(assertion)], assertion, (iterable) => Just(iterable.size));
}
