import type { Refinement, Transform } from "@fncts/schema/AST";

import { anything, deepEqualTo, strictEqualTo } from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema validation AST", () => {
  test("decodes the base before invoking validations", () => {
    let calls     = 0;
    const nonZero = Validation((n: number) => {
      calls++;
      return n !== 0;
    }, "NonZero" as string);
    const schema = Schema.fromAST<number>(AST.createValidation(AST.numberKeyword, Vector(nonZero)));

    const badCheck  = expectDecodeFailure(schema, "abc", ParseError.TypeError(AST.numberKeyword, "abc"));
    const zeroCalls = calls.assert(strictEqualTo(0));
    const goodCheck = expectDecodeSuccess(schema, 1, 1);
    const oneCall   = calls.assert(strictEqualTo(1));
    const nonEmpty  = Validation((s: string) => s.length > 0, "NonEmpty" as string);
    const strSchema = Schema.fromAST<string>(AST.createValidation(AST.stringKeyword, Vector(nonEmpty)));
    const nullCheck = expectDecodeFailure(strSchema, null, ParseError.TypeError(AST.stringKeyword, null));

    return badCheck && zeroCalls && goodCheck && oneCall && nullCheck;
  });

  test("reports the first failed brand or every failed brand with allErrors", () => {
    const positive = Validation((n: number) => n > 0, "Positive" as string);
    const integer  = Validation((n: number) => Number.isInteger(n), "Integer" as string);
    const schema   = Schema.fromAST<number>(AST.createValidation(AST.numberKeyword, Vector(positive, integer)));

    return (
      expectDecodeFailure(
        schema,
        -1.5,
        ParseError.TypeError(AST.createValidation(AST.numberKeyword, Vector(positive)), -1.5),
      ) &&
      expectDecodeFailure(schema, -1.5, ParseError.TypeError(schema.ast, -1.5), { allErrors: true }) &&
      expectEncodeFailure(schema, -1.5, ParseError.TypeError(schema.ast, -1.5), { allErrors: true })
    );
  });

  test("validates decoded values and encodes through the underlying transform", () => {
    const transform = Schema.string.transform(
      Schema.number,
      (s) => Number(s),
      (n) => String(n),
    );
    const positive = Validation((n: number) => n > 0, "Positive" as string);
    const schema   = Schema.fromAST<number>(AST.createValidation(transform.ast, Vector(positive)));

    return (
      expectDecodeSuccess(schema, "42", 42) &&
      expectEncodeSuccess(schema, 42, "42") &&
      expectDecodeFailure(schema, "-1", ParseError.TypeError(schema.ast, -1)) &&
      expectEncodeFailure(schema, -1, ParseError.TypeError(schema.ast, -1)) &&
      expectEncodeFailure(schema, "42", anything)
    );
  });

  test("refinement encode uses the underlying encoder, not its decoder", () => {
    const transform = Schema.string.transform(
      Schema.number,
      (s) => Number(s),
      (n) => String(n),
    );
    const schema = Schema.fromAST<number>(AST.createRefinement(transform.ast, (n: number) => n > 0));

    return (
      expectDecodeSuccess(schema, "42", 42) &&
      expectEncodeSuccess(schema, 42, "42") &&
      expectEncodeFailure(schema, -1, anything)
    );
  });

  test("encodes mixed consecutive filter and validation chains once in inner-to-outer order", () => {
    const order: Array<string> = [];
    let transformCalls         = 0;

    const transform = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(Number(s)),
      (n) => {
        transformCalls++;
        order.push("encode");
        return ParseResult.succeed(String(n));
      },
    );

    const innerFilter = AST.createRefinement(transform.ast, (n: number) => {
      order.push("inner");
      return n > 0;
    });
    const positive = Validation((n: number) => {
      order.push("brand1");
      return n >= 10;
    }, "AtLeastTen" as string);
    const even = Validation((n: number) => {
      order.push("brand2");
      return n % 2 === 0;
    }, "Even" as string);
    const validation  = AST.createValidation(innerFilter, Vector(positive, even));
    const outerFilter = AST.createRefinement(validation, (n: number) => {
      order.push("outer");
      return n < 100;
    });
    const schema = Schema.fromAST<number>(outerFilter);

    // Success: decode still works, encode runs each step once inner-to-outer
    const decodeOk = expectDecodeSuccess(schema, "42", 42);
    order.length   = 0;
    transformCalls = 0;
    const encodeOk =
      expectEncodeSuccess(schema, 42, "42") &&
      order.assert(deepEqualTo(["inner", "brand1", "brand2", "outer", "encode"])) &&
      transformCalls.assert(strictEqualTo(1));

    // Wrong input type: base decoded-form fails, no wrapper or encoder runs
    order.length    = 0;
    transformCalls  = 0;
    const wrongType =
      expectEncodeFailure(schema, "42", ParseError.TypeError(AST.numberKeyword, "42")) &&
      order.assert(deepEqualTo([])) &&
      transformCalls.assert(strictEqualTo(0));

    // Failed inner filter: outer wrappers and encoder make zero calls
    order.length      = 0;
    transformCalls    = 0;
    const failedInner =
      expectEncodeFailure(schema, -1, ParseError.TypeError(innerFilter, -1)) &&
      order.assert(deepEqualTo(["inner"])) &&
      transformCalls.assert(strictEqualTo(0));

    // Multiple failed brands without allErrors
    order.length           = 0;
    transformCalls         = 0;
    const failedBrandFirst =
      expectEncodeFailure(schema, 5, ParseError.TypeError(AST.createValidation(innerFilter, Vector(positive)), 5)) &&
      order.assert(deepEqualTo(["inner", "brand1"])) &&
      transformCalls.assert(strictEqualTo(0));

    // Multiple failed brands with allErrors
    order.length         = 0;
    transformCalls       = 0;
    const failedBrandAll =
      expectEncodeFailure(schema, 5, ParseError.TypeError(validation, 5), { allErrors: true }) &&
      order.assert(deepEqualTo(["inner", "brand1", "brand2"])) &&
      transformCalls.assert(strictEqualTo(0));

    // Encoder failure on a value passing all wrappers
    let failEncodeCalls            = 0;
    const failOrder: Array<string> = [];
    const failTransform            = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(Number(s)),
      (n) => {
        failEncodeCalls++;
        failOrder.push("encode");
        return ParseResult.fail(ParseError.TypeError(AST.stringKeyword, n));
      },
    );
    const failInner = AST.createRefinement(failTransform.ast, (n: number) => {
      failOrder.push("inner");
      return n > 0;
    });
    const failBrand = Validation((n: number) => {
      failOrder.push("brand");
      return n < 100;
    }, "Small" as string);
    const failVal   = AST.createValidation(failInner, Vector(failBrand));
    const failOuter = AST.createRefinement(failVal, (n: number) => {
      failOrder.push("outer");
      return n % 2 === 0;
    });
    const failSchema = Schema.fromAST<number>(failOuter);
    const encodeFail =
      expectEncodeFailure(
        failSchema,
        42,
        ParseError.TransformationError(
          failTransform.ast as Transform,
          42,
          "Transformation",
          ParseError.TypeError(AST.stringKeyword, 42),
        ),
      ) &&
      failOrder.assert(deepEqualTo(["inner", "brand", "outer", "encode"])) &&
      failEncodeCalls.assert(strictEqualTo(1));

    return decodeOk && encodeOk && wrongType && failedInner && failedBrandFirst && failedBrandAll && encodeFail;
  });
});

suite("Schema brand", () => {
  test("decodes integers that satisfy the brand validation", () => {
    const intValidation = Validation((n: number): n is number => Number.isInteger(n), "Integer");
    const schema        = Schema.number.brand(intValidation);

    return (
      expectDecodeSuccess(schema, 1, 1) &&
      expectDecodeSuccess(schema, 42, 42) &&
      expectDecodeSuccess(schema, 0, 0) &&
      expectDecodeSuccess(schema, -10, -10)
    );
  });

  test("fails decode at the Predicate stage when brand validation rejects a number", () => {
    const intValidation = Validation((n: number): n is number => Number.isInteger(n), "Integer");
    const schema        = Schema.number.brand(intValidation);

    return expectDecodeFailure(
      schema,
      1.5,
      ParseError.RefinementError(schema.ast as Refinement, 1.5, "Predicate", ParseError.TypeError(schema.ast, 1.5)),
    );
  });

  test("fails decode at the From stage when input is not a number", () => {
    const intValidation = Validation((n: number): n is number => Number.isInteger(n), "Integer");
    const schema        = Schema.number.brand(intValidation);

    return expectDecodeFailure(
      schema,
      "not a number",
      ParseError.RefinementError(
        schema.ast as Refinement,
        "not a number",
        "From",
        ParseError.TypeError(AST.numberKeyword, "not a number"),
      ),
    );
  });

  test("with string brand", () => {
    const nonEmptyValidation = Validation((s: string): s is string => s.length > 0, "NonEmpty");
    const schema             = Schema.string.brand(nonEmptyValidation);

    return (
      expectDecodeSuccess(schema, "hello", "hello") &&
      expectDecodeFailure(
        schema,
        "",
        ParseError.RefinementError(schema.ast as Refinement, "", "Predicate", ParseError.TypeError(schema.ast, "")),
      )
    );
  });
});
