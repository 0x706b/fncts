import { strictEqualTo } from "@fncts/test/control/Assertion";
import { AssertionIOTypeId, isAssertionIO } from "@fncts/test/control/AssertionIO/definition";
import {
  AssertionAnnotation,
  AssertionAnnotationTypeId,
  isAssertionAnnotation,
} from "@fncts/test/data/AssertionAnnotation";
import { AssertionValue } from "@fncts/test/data/AssertionValue";
import { FailureDetails, FailureDetailsTypeId, isFailureDetails } from "@fncts/test/data/FailureDetails";
import { FreeBooleanAlgebra } from "@fncts/test/data/FreeBooleanAlgebra";
import { isRender, RenderFunction, RenderInfix, RenderTypeId } from "@fncts/test/data/Render";
import { RenderValue } from "@fncts/test/data/RenderParam";
import { isTestAnnotation, TestAnnotation, TestAnnotationTypeId } from "@fncts/test/data/TestAnnotation";
import { describe, expect, it } from "vitest";

function checkNegative(guard: (u: unknown) => boolean, typeId: symbol, sample: object) {
  const shadowed = Object.create(Object.getPrototypeOf(sample));
  Object.assign(shadowed, sample);
  Object.defineProperty(shadowed, typeId, { value: typeId, configurable: true });
  const wrongInherited = Object.create({ [typeId]: Symbol.for("wrong") });

  expect(guard({ ...sample })).toBe(false);
  expect(guard({ [typeId]: typeId })).toBe(false);
  expect(guard(shadowed)).toBe(false);
  expect(guard(Object.create({ [typeId]: typeId }))).toBe(true);
  expect(guard(wrongInherited)).toBe(false);
  expect(guard({})).toBe(false);
  expect(guard(null)).toBe(false);
  expect(guard(undefined)).toBe(false);
  expect(guard(0)).toBe(false);
  expect(guard("str")).toBe(false);
  expect(guard(true)).toBe(false);
  expect(guard(Symbol())).toBe(false);
}

describe("test identity guards", () => {
  it("isAssertionIO accepts genuine AssertionIO and rejects invalid inputs", () => {
    const assertion = strictEqualTo(1);
    expect(isAssertionIO(assertion)).toBe(true);
    checkNegative(isAssertionIO, AssertionIOTypeId, assertion);
  });

  it("isAssertionAnnotation accepts genuine AssertionAnnotation and rejects invalid inputs", () => {
    const ann = new AssertionAnnotation<number>(Tag<number>("ann"), "test", (a, b) => a + b);
    expect(isAssertionAnnotation(ann)).toBe(true);
    checkNegative(isAssertionAnnotation, AssertionAnnotationTypeId, ann);
  });

  it("isFailureDetails accepts genuine FailureDetails and rejects invalid inputs", () => {
    const assertion = strictEqualTo(1);
    const av        = new AssertionValue(
      LazyValue(() => assertion),
      2,
      LazyValue(() => FreeBooleanAlgebra.success(null as any)),
    );
    const details = new FailureDetails(Cons(av), Nothing());
    expect(isFailureDetails(details)).toBe(true);
    checkNegative(isFailureDetails, FailureDetailsTypeId, details);
  });

  it("isRender accepts RenderFunction and RenderInfix and rejects invalid inputs", () => {
    const fn    = new RenderFunction("f", Conc.empty());
    const infix = new RenderInfix(new RenderValue(1), "==", new RenderValue(2));
    expect(isRender(fn)).toBe(true);
    expect(isRender(infix)).toBe(true);
    checkNegative(isRender, RenderTypeId, fn);
    checkNegative(isRender, RenderTypeId, infix);
  });

  it("isTestAnnotation accepts genuine TestAnnotation and rejects invalid inputs", () => {
    const ann = new TestAnnotation<number>(Tag<number>("tann"), "test", 0, (a, b) => a + b);
    expect(isTestAnnotation(ann)).toBe(true);
    checkNegative(isTestAnnotation, TestAnnotationTypeId, ann);
  });
});
