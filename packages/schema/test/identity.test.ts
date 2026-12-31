import { ASTTypeId, isAST, StringKeyword } from "@fncts/schema/AST";
import { ASTAnnotation, ASTAnnotationTypeId, isASTAnnotation } from "@fncts/schema/ASTAnnotation";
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

describe("schema identity guards", () => {
  it("isAST accepts AST subclasses and rejects invalid inputs", () => {
    const ast = new StringKeyword();
    expect(isAST(ast)).toBe(true);
    checkNegative(isAST, ASTTypeId, ast);
  });

  it("isASTAnnotation accepts genuine ASTAnnotation and rejects invalid inputs", () => {
    const annotation = new ASTAnnotation<string>(Tag<string>("doc"), "doc", (_, b) => b);
    expect(isASTAnnotation(annotation)).toBe(true);
    checkNegative(isASTAnnotation, ASTAnnotationTypeId, annotation);
  });
});
