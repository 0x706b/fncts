import type { Refinement, Transform, TypeLiteral } from "@fncts/schema/AST";
import type { TypeLiteralError } from "@fncts/schema/ParseError";

import { ParseErrorTag } from "@fncts/schema/ParseError";
import {
  anything,
  deepEqualTo,
  isFalse,
  isJust,
  isLeft,
  isRight,
  isTrue,
  strictEqualTo,
} from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Record Schema", () => {
  test("decodes a record of string keys to string values", () => {
    const schema = Schema.record(Schema.string, Schema.string);

    return expectDecodeSuccess(schema, { a: "a", b: "b" }, { a: "a", b: "b" });
  });

  test("fails decode with all value errors when allErrors is true", () => {
    const schema = Schema.record(Schema.string, Schema.string);

    return expectDecodeFailure(
      schema,
      { a: 1, b: 2 },
      ParseError.TypeLiteralError(
        schema.ast as TypeLiteral,
        { a: 1, b: 2 },
        Vector(
          ParseError.KeyError(AST.createLiteral("a"), "a", ParseError.TypeError(AST.stringKeyword, 1)),
          ParseError.KeyError(AST.createLiteral("b"), "b", ParseError.TypeError(AST.stringKeyword, 2)),
        ),
      ),
      { allErrors: true },
    );
  });

  test("preserves own __proto__ key as data property", () => {
    const valueSchema = Schema.struct({ admin: Schema.boolean });
    const schema      = Schema.record(Schema.string, valueSchema);
    const input       = JSON.parse('{"__proto__":{"admin":true},"a":{"admin":false}}');

    const checkValid = (res: ParseResult<any>) =>
      res.match(
        () => res.assert(isRight(anything)),
        (out: { a: { admin: boolean } }) =>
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
          out.a.assert(deepEqualTo({ admin: false })),
      );

    const invalid       = JSON.parse('{"__proto__":{"admin":"nope"}}');
    const expectedError = ParseError.TypeLiteralError(
      schema.ast as TypeLiteral,
      invalid,
      Vector(
        ParseError.KeyError(
          AST.createLiteral("__proto__"),
          "__proto__",
          ParseError.TypeLiteralError(
            valueSchema.ast as TypeLiteral,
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
    );

    return (
      checkValid(schema.decode(input)) &&
      checkValid(schema.encode(input)) &&
      expectDecodeFailure(schema, invalid, expectedError) &&
      expectEncodeFailure(schema, invalid, expectedError)
    );
  });

  test("preserves symbol keys", () => {
    const sym    = Symbol("k");
    const schema = Schema.record(Schema.symbol, Schema.string);
    const input  = { [sym]: "value" };

    return expectDecodeSuccess(schema, input, input) && expectEncodeSuccess(schema, input, input);
  });

  test("rejects invalid record keys without reading their values and distinguishes value failures across modes and directions", () => {
    const keySchema   = Schema.string.filter((s): s is string => s.startsWith("k_"));
    const decodeCause = ParseError.TypeError(AST.numberKeyword, "bad");
    const encodeCause = ParseError.TypeError(AST.stringKeyword, -1);
    const valueSchema = Schema.string.transformOrFail(
      Schema.number,
      (s) => {
        const n = parseInt(s, 10);
        return isNaN(n) ? ParseResult.fail(decodeCause) : ParseResult.succeed(n);
      },
      (n) => (n < 0 ? ParseResult.fail(encodeCause) : ParseResult.succeed(String(n))),
    );
    const schema = Schema.record(keySchema, valueSchema);

    const makeInvalidKeyObject = (rest: Record<PropertyKey, unknown>) => {
      const obj: Record<string, unknown> = {};
      Object.defineProperty(obj, "bad", {
        get() {
          throw new Error("should not read value for rejected key");
        },
        enumerable: true,
        configurable: true,
      });
      return Object.assign(obj, rest);
    };

    const assertRecordFailure = (
      res: ParseResult<any>,
      expectedActual: unknown,
      expectedErrors: Vector<any>,
      expectedOutput: Record<string, unknown>,
    ) =>
      res.match(
        (err) => {
          if (err._tag !== ParseErrorTag.TypeLiteral) {
            return err._tag.assert(strictEqualTo(ParseErrorTag.TypeLiteral));
          }
          const tlErr = err as TypeLiteralError;
          return (
            tlErr.ast.assert(strictEqualTo(schema.ast)) &&
            Object.is(tlErr.actual, expectedActual).assert(isTrue) &&
            tlErr.errors.assert(deepEqualTo(expectedErrors)) &&
            tlErr.output.assert(deepEqualTo(expectedOutput))
          );
        },
        () => res.assert(isLeft(anything)),
      );

    const decodeKeyErr = ParseError.KeyError(
      AST.createLiteral("bad"),
      "bad",
      ParseError.RefinementError(
        keySchema.ast as Refinement,
        "bad",
        "Predicate",
        ParseError.TypeError(keySchema.ast, "bad"),
      ),
    );
    const encodeKeyErr = ParseError.KeyError(
      AST.createLiteral("bad"),
      "bad",
      ParseError.TypeError(keySchema.ast, "bad"),
    );
    const decodeValErr = ParseError.KeyError(
      AST.createLiteral("k_bad"),
      "k_bad",
      ParseError.TransformationError(valueSchema.ast as Transform, "bad", "Transformation", decodeCause),
    );
    const encodeValErr = ParseError.KeyError(
      AST.createLiteral("k_bad"),
      "k_bad",
      ParseError.TransformationError(valueSchema.ast as Transform, -1, "Transformation", encodeCause),
    );

    const decodeKeyOnly = makeInvalidKeyObject({ k_ok: "1" });
    const decodeValOnly = { k_bad: "bad", k_ok: "1" };
    const decodeBoth    = makeInvalidKeyObject({ k_bad: "bad", k_ok: "1" });
    const encodeKeyOnly = makeInvalidKeyObject({ k_ok: 1 });
    const encodeValOnly = { k_bad: -1, k_ok: 1 };
    const encodeBoth    = makeInvalidKeyObject({ k_bad: -1, k_ok: 1 });

    return (
      assertRecordFailure(schema.decode(decodeKeyOnly), decodeKeyOnly, Vector(decodeKeyErr), {}) &&
      assertRecordFailure(schema.decode(decodeKeyOnly, { allErrors: true }), decodeKeyOnly, Vector(decodeKeyErr), {
        k_ok: 1,
      }) &&
      assertRecordFailure(schema.decode(decodeValOnly), decodeValOnly, Vector(decodeValErr), {}) &&
      assertRecordFailure(schema.decode(decodeValOnly, { allErrors: true }), decodeValOnly, Vector(decodeValErr), {
        k_ok: 1,
      }) &&
      assertRecordFailure(schema.decode(decodeBoth), decodeBoth, Vector(decodeKeyErr), {}) &&
      assertRecordFailure(
        schema.decode(decodeBoth, { allErrors: true }),
        decodeBoth,
        Vector(decodeKeyErr, decodeValErr),
        { k_ok: 1 },
      ) &&
      assertRecordFailure(schema.encode(encodeKeyOnly as any), encodeKeyOnly, Vector(encodeKeyErr), {}) &&
      assertRecordFailure(
        schema.encode(encodeKeyOnly as any, { allErrors: true }),
        encodeKeyOnly,
        Vector(encodeKeyErr),
        { k_ok: "1" },
      ) &&
      assertRecordFailure(schema.encode(encodeValOnly as any), encodeValOnly, Vector(encodeValErr), {}) &&
      assertRecordFailure(
        schema.encode(encodeValOnly as any, { allErrors: true }),
        encodeValOnly,
        Vector(encodeValErr),
        { k_ok: "1" },
      ) &&
      assertRecordFailure(schema.encode(encodeBoth as any), encodeBoth, Vector(encodeKeyErr), {}) &&
      assertRecordFailure(
        schema.encode(encodeBoth as any, { allErrors: true }),
        encodeBoth,
        Vector(encodeKeyErr, encodeValErr),
        { k_ok: "1" },
      )
    );
  });
});
