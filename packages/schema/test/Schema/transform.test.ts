import type { Transform } from "@fncts/schema/AST";

import { TransformationError, TypeError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeSuccess } from "../utils.js";

suite("Schema transform", () => {
  test("decodes decimal strings as numbers", () => {
    const schema = Schema.string.transform(
      Schema.number,
      (s) => parseInt(s, 10),
      (n) => String(n),
    );

    return (
      expectDecodeSuccess(schema, "42", 42) &&
      expectDecodeSuccess(schema, "0", 0) &&
      expectDecodeSuccess(schema, "-5", -5)
    );
  });

  test('encodes the number 42 as the string "42"', () => {
    const schema = Schema.string.transform(
      Schema.number,
      (s) => parseInt(s, 10),
      (n) => String(n),
    );

    return expectEncodeSuccess(schema, 42, "42");
  });

  test("fails decode at the Encoded stage when input is not a string", () => {
    const schema = Schema.string.transform(
      Schema.number,
      (s) => parseInt(s, 10),
      (n) => String(n),
    );

    return expectDecodeFailure(
      schema,
      42,
      TransformationError(schema.ast as Transform, 42, "Encoded", TypeError(AST.stringKeyword, 42)),
    );
  });

  test("fails decode at the Transformation stage when callback returns an error", () => {
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => {
        const n = parseInt(s, 10);
        if (isNaN(n)) return ParseResult.fail(TypeError(AST.numberKeyword, s));
        return ParseResult.succeed(n);
      },
      (n) => ParseResult.succeed(String(n)),
    );

    return expectDecodeFailure(
      schema,
      "not a number",
      TransformationError(
        schema.ast as Transform,
        "not a number",
        "Transformation",
        TypeError(AST.numberKeyword, "not a number"),
      ),
    );
  });

  test("chained transforms", () => {
    const stringToNumber = Schema.string.transform(
      Schema.number,
      (s) => parseInt(s, 10),
      (n) => String(n),
    );
    const schema = stringToNumber.transform(
      Schema.string,
      (n) => `num:${n}`,
      (s) => parseInt(s.replace("num:", ""), 10),
    );

    return expectDecodeSuccess(schema, "42", "num:42");
  });
});
