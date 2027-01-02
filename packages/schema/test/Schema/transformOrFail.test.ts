import type { Refinement, Transform } from "@fncts/schema/AST";

import { RefinementError, TransformationError, TypeError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema transformOrFail", () => {
  test("decodes decimal strings as numbers", () => {
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => {
        const n = parseInt(s, 10);
        if (isNaN(n)) return ParseResult.fail(TypeError(AST.numberKeyword, s));
        return ParseResult.succeed(n);
      },
      (n) => ParseResult.succeed(String(n)),
    );

    return expectDecodeSuccess(schema, "42", 42) && expectDecodeSuccess(schema, "0", 0);
  });

  test('encodes the number 42 as the string "42"', () => {
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => {
        const n = parseInt(s, 10);
        if (isNaN(n)) return ParseResult.fail(TypeError(AST.numberKeyword, s));
        return ParseResult.succeed(n);
      },
      (n) => ParseResult.succeed(String(n)),
    );

    return expectEncodeSuccess(schema, 42, "42");
  });

  test("fails decode at the Encoded stage when input validation fails", () => {
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => ParseResult.succeed(String(n)),
    );

    return expectDecodeFailure(
      schema,
      42,
      TransformationError(schema.ast as Transform, 42, "Encoded", TypeError(AST.stringKeyword, 42)),
    );
  });

  test("fails decode at the Transformation stage when decode callback fails", () => {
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

  test("fails decode at the Transformation stage when callback rejects parsed negative number", () => {
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => {
        const n = parseInt(s, 10);
        if (n < 0) return ParseResult.fail(TypeError(AST.numberKeyword, n));
        return ParseResult.succeed(n);
      },
      (n) => ParseResult.succeed(String(n)),
    );

    return expectDecodeFailure(
      schema,
      "-5",
      TransformationError(schema.ast as Transform, "-5", "Transformation", TypeError(AST.numberKeyword, -5)),
    );
  });

  test("fails decode at the Type stage when output validation fails", () => {
    const positiveNumber = Schema.number.filter((n): n is number => n > 0);
    const schema         = Schema.string.transformOrFail(
      positiveNumber,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => ParseResult.succeed(String(n)),
    );

    return expectDecodeFailure(
      schema,
      "-1",
      TransformationError(
        schema.ast as Transform,
        "-1",
        "Type",
        RefinementError(positiveNumber.ast as Refinement, -1, "Predicate", TypeError(positiveNumber.ast, -1)),
      ),
    );
  });

  test("fails encode at the Type stage when input validation fails", () => {
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => ParseResult.succeed(String(n)),
    );

    return expectEncodeFailure(
      schema,
      "42",
      TransformationError(schema.ast as Transform, "42", "Type", TypeError(AST.numberKeyword, "42")),
    );
  });

  test("fails encode at the Transformation stage when encode callback fails", () => {
    const cause  = TypeError(AST.stringKeyword, -1);
    const schema = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n < 0 ? ParseResult.fail(cause) : ParseResult.succeed(String(n))),
    );

    return expectEncodeFailure(schema, -1, TransformationError(schema.ast as Transform, -1, "Transformation", cause));
  });

  test("fails encode at the Encoded stage when output validation fails", () => {
    const nonEmptyString = Schema.string.filter((s): s is string => s.length > 0);
    const schema         = nonEmptyString.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => ParseResult.succeed(n === 0 ? "" : String(n)),
    );

    return expectEncodeFailure(
      schema,
      0,
      TransformationError(schema.ast as Transform, 0, "Encoded", TypeError(nonEmptyString.ast, "")),
    );
  });

  test("with complex transformation", () => {
    const schema = Schema.struct({
      firstName: Schema.string,
      lastName: Schema.string,
    }).transformOrFail(
      Schema.struct({
        fullName: Schema.string,
      }),
      (input) => {
        if (input.firstName.length === 0) {
          return ParseResult.fail(TypeError(AST.stringKeyword, input.firstName));
        }
        return ParseResult.succeed({ fullName: `${input.firstName} ${input.lastName}` });
      },
      (input) => {
        const parts = input.fullName.split(" ");
        if (parts.length < 2) {
          return ParseResult.fail(TypeError(AST.stringKeyword, input.fullName));
        }
        return ParseResult.succeed({ firstName: parts[0]!, lastName: parts.slice(1).join(" ") });
      },
    );

    return expectDecodeSuccess(schema, { firstName: "John", lastName: "Doe" }, { fullName: "John Doe" });
  });
});
