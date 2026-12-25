import type { Refinement } from "@fncts/schema/AST";

import { RefinementError, TypeError } from "@fncts/schema/ParseError";
import { assert } from "vitest";

import { expectFailure, expectSuccess } from "../utils.js";

suite("Schema validation AST", () => {
  test("decodes the base before invoking validations", () => {
    let calls     = 0;
    const nonZero = Validation((n: number) => {
      calls++;
      return n !== 0;
    }, "NonZero" as string);
    const schema = Schema.fromAST<number>(AST.createValidation(AST.numberKeyword, Vector(nonZero)));
    expectFailure(schema, "abc", TypeError(AST.numberKeyword, "abc"));
    assert.strictEqual(calls, 0);
    expectSuccess(schema, 1, 1);
    assert.strictEqual(calls, 1);

    const nonEmpty     = Validation((s: string) => s.length > 0, "NonEmpty" as string);
    const stringSchema = Schema.fromAST<string>(AST.createValidation(AST.stringKeyword, Vector(nonEmpty)));
    expectFailure(stringSchema, null, TypeError(AST.stringKeyword, null));
  });

  test("reports the first failed brand or every failed brand with allErrors", () => {
    const positive = Validation((n: number) => n > 0, "Positive" as string);
    const integer  = Validation((n: number) => Number.isInteger(n), "Integer" as string);
    const schema   = Schema.fromAST<number>(AST.createValidation(AST.numberKeyword, Vector(positive, integer)));
    expectFailure(schema, -1.5, TypeError(AST.createValidation(AST.numberKeyword, Vector(positive)), -1.5));
    expectFailure(schema, -1.5, TypeError(schema.ast, -1.5), { allErrors: true });
    assert.deepEqual(schema.encode(-1.5, { allErrors: true }), ParseResult.fail(TypeError(schema.ast, -1.5)));
  });

  test("validates decoded values and encodes through the underlying transform", () => {
    const transform = Schema.string.transform(
      Schema.number,
      (s) => Number(s),
      (n) => String(n),
    );
    const positive = Validation((n: number) => n > 0, "Positive" as string);
    const schema   = Schema.fromAST<number>(AST.createValidation(transform.ast, Vector(positive)));
    expectSuccess(schema, "42", 42);
    assert.deepEqual(schema.encode(42), ParseResult.succeed("42"));
    expectFailure(schema, "-1", TypeError(schema.ast, -1));
    assert.deepEqual(schema.encode(-1), ParseResult.fail(TypeError(schema.ast, -1)));
    assert.isTrue(schema.encode("42").isLeft());
  });

  test("refinement encode uses the underlying encoder, not its decoder", () => {
    const transform = Schema.string.transform(
      Schema.number,
      (s) => Number(s),
      (n) => String(n),
    );
    const schema = Schema.fromAST<number>(AST.createRefinement(transform.ast, (n: number) => n > 0));
    expectSuccess(schema, "42", 42);
    assert.deepEqual(schema.encode(42), ParseResult.succeed("42"));
    assert.isTrue(schema.encode(-1).isLeft());
  });
});

suite("Schema brand", () => {
  test("success", () => {
    const intValidation = Validation((n: number): n is number => Number.isInteger(n), "Integer");
    const schema        = Schema.number.brand(intValidation);

    expectSuccess(schema, 1, 1 as Brand.Type<typeof intValidation>);
    expectSuccess(schema, 42, 42 as Brand.Type<typeof intValidation>);
    expectSuccess(schema, 0, 0 as Brand.Type<typeof intValidation>);
    expectSuccess(schema, -10, -10 as Brand.Type<typeof intValidation>);
  });

  test("failure - validation", () => {
    const intValidation = Validation((n: number): n is number => Number.isInteger(n), "Integer");
    const schema        = Schema.number.brand(intValidation);

    expectFailure(schema, 1.5, RefinementError(schema.ast as Refinement, 1.5, "Predicate", TypeError(schema.ast, 1.5)));
  });

  test("failure - from", () => {
    const intValidation = Validation((n: number): n is number => Number.isInteger(n), "Integer");
    const schema        = Schema.number.brand(intValidation);

    expectFailure(
      schema,
      "not a number",
      RefinementError(schema.ast as Refinement, "not a number", "From", TypeError(AST.numberKeyword, "not a number")),
    );
  });

  test("with string brand", () => {
    const nonEmptyValidation = Validation((s: string): s is string => s.length > 0, "NonEmpty");
    const schema             = Schema.string.brand(nonEmptyValidation);

    expectSuccess(schema, "hello", "hello" as Brand.Type<typeof nonEmptyValidation>);
    expectFailure(schema, "", RefinementError(schema.ast as Refinement, "", "Predicate", TypeError(schema.ast, "")));
  });
});
