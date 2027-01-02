import type { Transform, Tuple, TypeLiteral } from "@fncts/schema/AST";

import {} from "@fncts/schema/Guard";
import { isFalse, isTrue } from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema tuple", () => {
  test("parses every rest-tail element at its own index", () => {
    const ast = AST.createTuple(
      Vector.empty(),
      Just(Vector(AST.stringKeyword, AST.numberKeyword, AST.booleanKeyword, AST.stringKeyword)),
      true,
    );
    const schema  = Schema.fromAST<readonly [...string[], number, boolean, string]>(ast);
    const input   = ["a", "b", 1, true, "end"] as const;
    const invalid = ["a", "b", "bad", 0, 1];

    return (
      expectDecodeSuccess(schema, input, ["a", "b", 1, true, "end"]) &&
      expectDecodeSuccess(schema, [1, true, "end"], [1, true, "end"]) &&
      expectEncodeSuccess(schema, input, ["a", "b", 1, true, "end"]) &&
      schema.is(input).assert(isTrue) &&
      schema.is([1, true, "end"]).assert(isTrue) &&
      schema.is(["a", "b", 1, true, 0]).assert(isFalse) &&
      schema.is(["a", "b", 1, "bad", "end"]).assert(isFalse) &&
      schema.is([1, true]).assert(isFalse) &&
      schema.is([]).assert(isFalse) &&
      expectDecodeFailure(
        schema,
        invalid,
        ParseError.TupleError(
          ast,
          invalid,
          Vector(ParseError.IndexError(2, ParseError.TypeError(AST.numberKeyword, "bad"))),
          ["a", "b"],
        ),
      ) &&
      expectDecodeFailure(
        schema,
        invalid,
        ParseError.TupleError(
          ast,
          invalid,
          Vector(
            ParseError.IndexError(2, ParseError.TypeError(AST.numberKeyword, "bad")),
            ParseError.IndexError(3, ParseError.TypeError(AST.booleanKeyword, 0)),
            ParseError.IndexError(4, ParseError.TypeError(AST.stringKeyword, 1)),
          ),
          ["a", "b"],
        ),
        { allErrors: true },
      ) &&
      expectDecodeFailure(
        schema,
        [],
        ParseError.TupleError(
          ast,
          [],
          Vector(
            ParseError.IndexError(0, ParseError.MissingError),
            ParseError.IndexError(1, ParseError.MissingError),
            ParseError.IndexError(2, ParseError.MissingError),
          ),
        ),
        { allErrors: true },
      )
    );
  });

  test("decodes a two-element string and number tuple", () => {
    const schema = Schema.tuple(Schema.string, Schema.number);

    return expectDecodeSuccess(schema, ["hello", 42], ["hello", 42]);
  });

  test("decodes a single-element string tuple", () => {
    const schema = Schema.tuple(Schema.string);

    return expectDecodeSuccess(schema, ["hello"], ["hello"]);
  });

  test("decodes a mixed-type three-element tuple", () => {
    const schema = Schema.tuple(Schema.string, Schema.boolean, Schema.number);

    return expectDecodeSuccess(schema, ["a", true, 1], ["a", true, 1]);
  });

  test("fails decode when an element has the wrong type", () => {
    const schema = Schema.tuple(Schema.string, Schema.number);

    return expectDecodeFailure(
      schema,
      ["hello", "not a number"],
      ParseError.TupleError(
        schema.ast as Tuple,
        ["hello", "not a number"],
        Vector(ParseError.IndexError(1, ParseError.TypeError(AST.numberKeyword, "not a number"))),
        ["hello"],
      ),
    );
  });

  test("fails decode with all element errors when allErrors is true", () => {
    const schema = Schema.tuple(Schema.string, Schema.number, Schema.boolean);

    return expectDecodeFailure(
      schema,
      [1, "not a number", "not a boolean"],
      ParseError.TupleError(
        schema.ast as Tuple,
        [1, "not a number", "not a boolean"],
        Vector(
          ParseError.IndexError(0, ParseError.TypeError(AST.stringKeyword, 1)),
          ParseError.IndexError(1, ParseError.TypeError(AST.numberKeyword, "not a number")),
          ParseError.IndexError(2, ParseError.TypeError(AST.booleanKeyword, "not a boolean")),
        ),
      ),
      { allErrors: true },
    );
  });

  test("fails decode when input is not an array", () => {
    const schema = Schema.tuple(Schema.string, Schema.number);

    return expectDecodeFailure(schema, "not an array", ParseError.TypeError(AST.unknownArray, "not an array"));
  });

  test("fails decode when a required element is missing", () => {
    const schema = Schema.tuple(Schema.string, Schema.number);

    return expectDecodeFailure(
      schema,
      ["hello"],
      ParseError.TupleError(schema.ast as Tuple, ["hello"], Vector(ParseError.IndexError(1, ParseError.MissingError)), [
        "hello",
      ]),
    );
  });

  test("fails decode when an unexpected extra element is present", () => {
    const schema = Schema.tuple(Schema.string, Schema.number);

    return expectDecodeFailure(
      schema,
      ["hello", 42, "extra"],
      ParseError.TupleError(
        schema.ast as Tuple,
        ["hello", 42, "extra"],
        Vector(ParseError.IndexError(2, ParseError.UnexpectedError("extra"))),
        ["hello", 42],
      ),
    );
  });

  test("ignores extra elements without reading them when isUnexpectedAllowed is true", () => {
    const schema = Schema.tuple(Schema.string, Schema.number);

    const extraValid: Array<unknown> = ["hello", 42];
    extraValid.length                = 3;
    Object.defineProperty(extraValid, 2, {
      get() {
        throw new Error("should not read");
      },
      enumerable: true,
      configurable: true,
    });

    const extraWithBadElement: Array<unknown> = ["hello", "bad"];
    extraWithBadElement.length                = 3;
    Object.defineProperty(extraWithBadElement, 2, {
      get() {
        throw new Error("should not read");
      },
      enumerable: true,
      configurable: true,
    });
    const expectedDeclaredError = ParseError.TupleError(
      schema.ast as Tuple,
      extraWithBadElement,
      Vector(ParseError.IndexError(1, ParseError.TypeError(AST.numberKeyword, "bad"))),
      ["hello"],
    );

    return (
      expectDecodeSuccess(schema, extraValid, ["hello", 42], { isUnexpectedAllowed: true }) &&
      expectEncodeSuccess(schema, extraValid as any, ["hello", 42], { isUnexpectedAllowed: true }) &&
      expectDecodeFailure(schema, extraWithBadElement, expectedDeclaredError, {
        isUnexpectedAllowed: true,
        allErrors: true,
      }) &&
      expectEncodeFailure(schema, extraWithBadElement, expectedDeclaredError, {
        isUnexpectedAllowed: true,
        allErrors: true,
      })
    );
  });

  test("strict mode reports first or all unexpected indices and preserves missing/exact behavior", () => {
    const schema   = Schema.tuple(Schema.string, Schema.number);
    const extras   = ["a", 1, "x", "y"];
    const firstErr = ParseError.TupleError(
      schema.ast as Tuple,
      extras,
      Vector(ParseError.IndexError(2, ParseError.UnexpectedError("x"))),
      ["a", 1],
    );
    const allErr = ParseError.TupleError(
      schema.ast as Tuple,
      extras,
      Vector(
        ParseError.IndexError(2, ParseError.UnexpectedError("x")),
        ParseError.IndexError(3, ParseError.UnexpectedError("y")),
      ),
      ["a", 1],
    );
    const missingErr = ParseError.TupleError(
      schema.ast as Tuple,
      ["a"],
      Vector(ParseError.IndexError(1, ParseError.MissingError)),
      ["a"],
    );

    return (
      expectDecodeSuccess(schema, ["a", 1], ["a", 1]) &&
      expectEncodeSuccess(schema, ["a", 1], ["a", 1]) &&
      expectEncodeFailure(schema, ["a"], missingErr) &&
      expectDecodeFailure(schema, extras, firstErr) &&
      expectEncodeFailure(schema, extras, firstErr) &&
      expectDecodeFailure(schema, extras, allErr, { allErrors: true }) &&
      expectEncodeFailure(schema, extras, allErr, { allErrors: true })
    );
  });

  test("preserves first and aggregate errors and partial outputs when a struct is nested in a tuple", () => {
    const decodeCause    = ParseError.TypeError(AST.numberKeyword, "bad");
    const encodeCause    = ParseError.TypeError(AST.stringKeyword, -1);
    const stringToNumber = Schema.string.transformOrFail(
      Schema.number,
      (s) => {
        const n = parseInt(s, 10);
        return isNaN(n) ? ParseResult.fail(decodeCause) : ParseResult.succeed(n);
      },
      (n) => (n < 0 ? ParseResult.fail(encodeCause) : ParseResult.succeed(String(n))),
    );
    const innerStruct = Schema.struct({
      before: stringToNumber,
      badTransform: stringToNumber,
      badNumber: Schema.number,
      after: Schema.string,
    });
    const outerTuple = Schema.tuple(Schema.string, innerStruct, Schema.number, Schema.string);

    const decodeInput = [
      "first",
      { before: "1", badTransform: "bad", badNumber: "nope", after: "kept" },
      "not-a-num",
      "last",
    ];
    const encodeInput = [
      "first",
      { before: 1, badTransform: -1, badNumber: "nope", after: "kept" },
      "not-a-num",
      "last",
    ];

    const decodeBadTransformErr = ParseError.KeyError(
      AST.createLiteral("badTransform"),
      "badTransform",
      ParseError.TransformationError(stringToNumber.ast as Transform, "bad", "Transformation", decodeCause),
    );
    const encodeBadTransformErr = ParseError.KeyError(
      AST.createLiteral("badTransform"),
      "badTransform",
      ParseError.TransformationError(stringToNumber.ast as Transform, -1, "Transformation", encodeCause),
    );
    const badNumberErr = ParseError.KeyError(
      AST.createLiteral("badNumber"),
      "badNumber",
      ParseError.TypeError(AST.numberKeyword, "nope"),
    );
    const outerIndex2Err = ParseError.IndexError(2, ParseError.TypeError(AST.numberKeyword, "not-a-num"));

    return (
      expectDecodeFailure(
        outerTuple,
        decodeInput,
        ParseError.TupleError(
          outerTuple.ast as Tuple,
          decodeInput,
          Vector(
            ParseError.IndexError(
              1,
              ParseError.TypeLiteralError(
                innerStruct.ast as TypeLiteral,
                decodeInput[1],
                Vector(decodeBadTransformErr),
                { before: 1 },
              ),
            ),
          ),
          ["first"],
        ),
      ) &&
      expectDecodeFailure(
        outerTuple,
        decodeInput,
        ParseError.TupleError(
          outerTuple.ast as Tuple,
          decodeInput,
          Vector(
            ParseError.IndexError(
              1,
              ParseError.TypeLiteralError(
                innerStruct.ast as TypeLiteral,
                decodeInput[1],
                Vector(decodeBadTransformErr, badNumberErr),
                { before: 1, after: "kept" },
              ),
            ),
            outerIndex2Err,
          ),
          ["first", "last"],
        ),
        { allErrors: true },
      ) &&
      expectEncodeFailure(
        outerTuple,
        encodeInput,
        ParseError.TupleError(
          outerTuple.ast as Tuple,
          encodeInput,
          Vector(
            ParseError.IndexError(
              1,
              ParseError.TypeLiteralError(
                innerStruct.ast as TypeLiteral,
                encodeInput[1],
                Vector(encodeBadTransformErr),
                { before: "1" },
              ),
            ),
          ),
          ["first"],
        ),
      ) &&
      expectEncodeFailure(
        outerTuple,
        encodeInput,
        ParseError.TupleError(
          outerTuple.ast as Tuple,
          encodeInput,
          Vector(
            ParseError.IndexError(
              1,
              ParseError.TypeLiteralError(
                innerStruct.ast as TypeLiteral,
                encodeInput[1],
                Vector(encodeBadTransformErr, badNumberErr),
                { before: "1", after: "kept" },
              ),
            ),
            outerIndex2Err,
          ),
          ["first", "last"],
        ),
        { allErrors: true },
      )
    );
  });
});
