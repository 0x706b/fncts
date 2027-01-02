import type { Transform, Tuple, TypeLiteral } from "@fncts/schema/AST";

import {} from "@fncts/schema/Guard";
import { anything, deepEqualTo, isFalse, isJust, isRight, isTrue, strictEqualTo } from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Struct Schema", () => {
  test("decodes valid structs and strips unexpected keys when allowed", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    });

    return (
      expectDecodeSuccess(schema, { a: 42, b: "hello" }, { a: 42, b: "hello" }) &&
      expectDecodeSuccess(
        schema,
        { a: 42, b: "hello", c: "unexpected" },
        { a: 42, b: "hello" },
        { isUnexpectedAllowed: true },
      )
    );
  });

  test("fails decode for wrong field type, non-object input, and unexpected keys", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    });

    return (
      expectDecodeFailure(
        schema,
        { a: 42, b: 42 },
        ParseError.TypeLiteralError(
          schema.ast as TypeLiteral,
          { a: 42, b: 42 },
          Vector(ParseError.KeyError(AST.createLiteral("b"), "b", ParseError.TypeError(AST.stringKeyword, 42))),
          { a: 42 },
        ),
      ) &&
      expectDecodeFailure(schema, 42, ParseError.TypeError(AST.unknownRecord, 42)) &&
      expectDecodeFailure(
        schema,
        { a: 42, b: "hello", c: "unexpected" },
        ParseError.TypeLiteralError(
          schema.ast as TypeLiteral,
          { a: 42, b: "hello", c: "unexpected" },
          Vector(ParseError.KeyError(AST.createLiteral("c"), "c", ParseError.UnexpectedError("unexpected"))),
          { a: 42, b: "hello" },
        ),
      )
    );
  });

  test("preserves own __proto__ key as data property", () => {
    const sym    = Symbol("sym");
    const schema = Schema.struct({
      ["__proto__"]: Schema.struct({ admin: Schema.boolean }),
      a: Schema.number,
      [sym]: Schema.string,
    });

    const input: any = JSON.parse('{"__proto__":{"admin":true},"a":1}');
    input[sym]       = "ok";

    const checkValid = (res: ParseResult<any>) =>
      res.match(
        () => res.assert(isRight(anything)),
        (out: { a: number; [sym]: string }) =>
          Maybe.fromNullable(Object.getPrototypeOf(out)).assert(isJust(strictEqualTo(Object.prototype))) &&
          Object.prototype.hasOwnProperty.call(out, "__proto__").assert(isTrue) &&
          Maybe.fromNullable(Object.getOwnPropertyDescriptor(out, "__proto__")).assert(
            isJust(
              deepEqualTo({
                value: { admin: true },
                writable: true,
                enumerable: true,
                configurable: true,
              }),
            ),
          ) &&
          ("admin" in out).assert(isFalse) &&
          out.a.assert(strictEqualTo(1)) &&
          out[sym].assert(strictEqualTo("ok")),
      );

    const invalid       = JSON.parse('{"__proto__":{"admin":"nope"},"a":1}');
    invalid[sym]        = "ok";
    const expectedError = ParseError.TypeLiteralError(
      schema.ast as TypeLiteral,
      invalid,
      Vector(
        ParseError.KeyError(
          AST.createLiteral("__proto__"),
          "__proto__",
          ParseError.TypeLiteralError(
            Schema.struct({ admin: Schema.boolean }).ast as TypeLiteral,
            invalid["__proto__"],
            Vector(
              ParseError.KeyError(
                AST.createLiteral("admin"),
                "admin",
                ParseError.TypeError(AST.booleanKeyword, "nope"),
              ),
            ),
          ),
        ),
      ),
      { a: 1, [sym]: "ok" },
    );

    return (
      checkValid(schema.decode(input)) &&
      checkValid(schema.encode(input)) &&
      expectDecodeFailure(schema, invalid, expectedError) &&
      expectEncodeFailure(schema, invalid, expectedError)
    );
  });

  test("declared __proto__ key bypasses index signature", () => {
    const ast = AST.createTypeLiteral(
      Vector(AST.createPropertySignature("__proto__", Schema.struct({ admin: Schema.boolean }).ast, false, true)),
      Vector(AST.createIndexSignature(AST.stringKeyword, AST.stringKeyword, true)),
    );
    const schema     = Schema.fromAST<any>(ast);
    const input: any = JSON.parse('{"__proto__":{"admin":true},"extra":"val"}');

    const checkValid = (res: ParseResult<any>) =>
      res.match(
        () => res.assert(isRight(anything)),
        (out: { extra: string }) =>
          Maybe.fromNullable(Object.getPrototypeOf(out)).assert(isJust(strictEqualTo(Object.prototype))) &&
          Maybe.fromNullable(Object.getOwnPropertyDescriptor(out, "__proto__")).assert(
            isJust(
              deepEqualTo({
                value: { admin: true },
                writable: true,
                enumerable: true,
                configurable: true,
              }),
            ),
          ) &&
          ("admin" in out).assert(isFalse) &&
          out.extra.assert(strictEqualTo("val")),
      );

    return checkValid(schema.decode(input)) && checkValid(schema.encode(input));
  });

  test("empty struct rejects null and undefined and returns other values unchanged", () => {
    const schema = Schema.struct({});
    const arr    = [1, 2];
    const obj    = { a: 1 };

    const nullishChecks = [null, undefined]
      .map((bad) => {
        const expected = ParseError.TypeError(schema.ast, bad);
        return (
          expectDecodeFailure(schema, bad, expected) &&
          expectEncodeFailure(schema, bad, expected) &&
          schema.is(bad).assert(isFalse)
        );
      })
      .reduce((a, b) => a && b);

    const validChecks = [false, 0, "", arr, obj]
      .map(
        (value) =>
          expectDecodeSuccess(schema, value, strictEqualTo(value)) &&
          expectEncodeSuccess(schema, value, strictEqualTo(value)) &&
          schema.is(value).assert(isTrue),
      )
      .reduce((a, b) => a && b);

    return nullishChecks && validChecks;
  });

  test("preserves first and aggregate errors and partial outputs when a tuple is nested in a struct", () => {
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
    const innerTuple  = Schema.tuple(Schema.string, stringToNumber, Schema.number, Schema.boolean);
    const afterStruct = Schema.struct({ label: Schema.string });
    const tailStruct  = Schema.struct({ done: Schema.string });
    const outerStruct = Schema.struct({
      before: stringToNumber,
      items: innerTuple,
      afterFail: afterStruct,
      tail: tailStruct,
    });

    const decodeInput = {
      before: "1",
      items: ["ok", "bad", "not-a-num", true],
      afterFail: { label: 42 },
      tail: { done: "end" },
    };
    const encodeInput = {
      before: 1,
      items: ["ok", -1, "not-a-num", true],
      afterFail: { label: 42 },
      tail: { done: "end" },
    };

    const decodeItem1Err = ParseError.IndexError(
      1,
      ParseError.TransformationError(stringToNumber.ast as Transform, "bad", "Transformation", decodeCause),
    );
    const decodeItem2Err = ParseError.IndexError(2, ParseError.TypeError(AST.numberKeyword, "not-a-num"));
    const encodeItem1Err = ParseError.IndexError(
      1,
      ParseError.TransformationError(stringToNumber.ast as Transform, -1, "Transformation", encodeCause),
    );
    const encodeItem2Err = ParseError.IndexError(2, ParseError.TypeError(AST.numberKeyword, "not-a-num"));
    const afterFailErr   = ParseError.KeyError(
      AST.createLiteral("afterFail"),
      "afterFail",
      ParseError.TypeLiteralError(
        afterStruct.ast as TypeLiteral,
        decodeInput.afterFail,
        Vector(ParseError.KeyError(AST.createLiteral("label"), "label", ParseError.TypeError(AST.stringKeyword, 42))),
      ),
    );

    return (
      expectDecodeFailure(
        outerStruct,
        decodeInput,
        ParseError.TypeLiteralError(
          outerStruct.ast as TypeLiteral,
          decodeInput,
          Vector(
            ParseError.KeyError(
              AST.createLiteral("items"),
              "items",
              ParseError.TupleError(innerTuple.ast as Tuple, decodeInput.items, Vector(decodeItem1Err), ["ok"]),
            ),
          ),
          { before: 1 },
        ),
      ) &&
      expectDecodeFailure(
        outerStruct,
        decodeInput,
        ParseError.TypeLiteralError(
          outerStruct.ast as TypeLiteral,
          decodeInput,
          Vector(
            ParseError.KeyError(
              AST.createLiteral("items"),
              "items",
              ParseError.TupleError(
                innerTuple.ast as Tuple,
                decodeInput.items,
                Vector(decodeItem1Err, decodeItem2Err),
                ["ok", true],
              ),
            ),
            afterFailErr,
          ),
          { before: 1, tail: { done: "end" } },
        ),
        { allErrors: true },
      ) &&
      expectEncodeFailure(
        outerStruct,
        encodeInput,
        ParseError.TypeLiteralError(
          outerStruct.ast as TypeLiteral,
          encodeInput,
          Vector(
            ParseError.KeyError(
              AST.createLiteral("items"),
              "items",
              ParseError.TupleError(innerTuple.ast as Tuple, encodeInput.items, Vector(encodeItem1Err), ["ok"]),
            ),
          ),
          { before: "1" },
        ),
      ) &&
      expectEncodeFailure(
        outerStruct,
        encodeInput,
        ParseError.TypeLiteralError(
          outerStruct.ast as TypeLiteral,
          encodeInput,
          Vector(
            ParseError.KeyError(
              AST.createLiteral("items"),
              "items",
              ParseError.TupleError(
                innerTuple.ast as Tuple,
                encodeInput.items,
                Vector(encodeItem1Err, encodeItem2Err),
                ["ok", true],
              ),
            ),
            afterFailErr,
          ),
          { before: "1", tail: { done: "end" } },
        ),
        { allErrors: true },
      )
    );
  });
});
