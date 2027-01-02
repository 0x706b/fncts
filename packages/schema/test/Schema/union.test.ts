import type { TypeLiteral, Union } from "@fncts/schema/AST";

import {} from "@fncts/schema/Guard";
import { anything, isFalse, isTrue } from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Union Schema", () => {
  test("decodes matching members of a struct union", () => {
    const schema = Schema.union(Schema.struct({ a: Schema.number }), Schema.struct({ b: Schema.string }));

    return (
      expectDecodeSuccess(schema, { a: 1 }, { a: 1 }) && expectDecodeSuccess(schema, { b: "hello" }, { b: "hello" })
    );
  });

  test("fails decode with all member errors when input matches no union member", () => {
    const schemaA = Schema.struct({ a: Schema.number });
    const schemaB = Schema.struct({ b: Schema.string });
    const schema  = Schema.union(schemaA, schemaB);

    return expectDecodeFailure(
      schema,
      { b: 1 },
      ParseError.UnionError(
        schema.ast as Union,
        { b: 1 },
        Vector(
          ParseError.UnionMemberError(
            schemaA.ast,
            ParseError.TypeLiteralError(
              schemaA.ast as TypeLiteral,
              { b: 1 },
              Vector(
                ParseError.KeyError(AST.createLiteral("a"), "a", ParseError.MissingError),
                ParseError.KeyError(AST.createLiteral("b"), "b", ParseError.UnexpectedError(1)),
              ),
            ),
          ),
          ParseError.UnionMemberError(
            schemaB.ast,
            ParseError.TypeLiteralError(
              schemaB.ast as TypeLiteral,
              { b: 1 },
              Vector(ParseError.KeyError(AST.createLiteral("b"), "b", ParseError.TypeError(AST.stringKeyword, 1))),
            ),
          ),
        ),
      ),
      { allErrors: true },
    );
  });

  test("supports constructor as field name and __proto__ as tag value without prototype collisions", () => {
    const ctorSchema = Schema.union(
      Schema.struct({ constructor: Schema.literal("a"), v: Schema.number }),
      Schema.struct({ constructor: Schema.literal("b"), v: Schema.string }),
    );
    const ctorCheck =
      expectDecodeSuccess(ctorSchema, { constructor: "a", v: 1 }, { constructor: "a", v: 1 }) &&
      expectEncodeSuccess(ctorSchema, { constructor: "a", v: 1 }, { constructor: "a", v: 1 }) &&
      ctorSchema.is({ constructor: "a", v: 1 }).assert(isTrue) &&
      ctorSchema.is({ constructor: "b", v: "hi" }).assert(isTrue) &&
      expectDecodeFailure(ctorSchema, { v: 1 }, anything) &&
      expectEncodeFailure(ctorSchema, { v: 1 }, anything) &&
      ctorSchema.is({ v: 1 }).assert(isFalse);

    const protoSchema = Schema.union(
      Schema.struct({ tag: Schema.literal("__proto__"), a: Schema.number }),
      Schema.struct({ tag: Schema.literal("other"), b: Schema.string }),
    );
    const protoOk =
      expectDecodeSuccess(protoSchema, { tag: "__proto__", a: 1 }, { tag: "__proto__", a: 1 }) &&
      expectEncodeSuccess(protoSchema, { tag: "__proto__", a: 1 }, { tag: "__proto__", a: 1 }) &&
      protoSchema.is({ tag: "__proto__", a: 1 }).assert(isTrue);
    const protoBad = [
      { tag: "toString", a: 1 },
      { tag: "constructor", a: 1 },
      { tag: "hasOwnProperty", a: 1 },
    ]
      .map(
        (bad) =>
          expectDecodeFailure(protoSchema, bad, anything) &&
          expectEncodeFailure(protoSchema, bad, anything) &&
          protoSchema.is(bad).assert(isFalse),
      )
      .reduce((a, b) => a && b);

    return ctorCheck && protoOk && protoBad;
  });

  test("distinguishes literal 1 and '1' sharing a search tree bucket", () => {
    const schema = Schema.union(
      Schema.struct({ tag: Schema.literal(1), value: Schema.number }),
      Schema.struct({ tag: Schema.literal("1"), value: Schema.string }),
    );

    return (
      expectDecodeSuccess(schema, { tag: 1, value: 42 }, { tag: 1, value: 42 }) &&
      expectDecodeSuccess(schema, { tag: "1", value: "ok" }, { tag: "1", value: "ok" }) &&
      expectEncodeSuccess(schema, { tag: 1, value: 42 }, { tag: 1, value: 42 }) &&
      expectEncodeSuccess(schema, { tag: "1", value: "ok" }, { tag: "1", value: "ok" }) &&
      schema.is({ tag: 1, value: 42 }).assert(isTrue) &&
      schema.is({ tag: "1", value: "ok" }).assert(isTrue) &&
      expectDecodeFailure(schema, { tag: 1, value: "ok" }, anything) &&
      expectEncodeFailure(schema, { tag: 1, value: "ok" }, anything) &&
      schema.is({ tag: 1, value: "ok" }).assert(isFalse) &&
      expectDecodeFailure(schema, { tag: "1", value: 42 }, anything) &&
      expectEncodeFailure(schema, { tag: "1", value: 42 }, anything) &&
      schema.is({ tag: "1", value: 42 }).assert(isFalse)
    );
  });

  test("rejects malformed object tags without coercing to string", () => {
    const malformed = { kind: { toString: 0 } };

    const strictSchema = Schema.union(
      Schema.struct({ kind: Schema.literal("a"), v: Schema.number }),
      Schema.struct({ kind: Schema.literal("b"), v: Schema.string }),
    );
    const strictCheck =
      expectDecodeFailure(strictSchema, malformed, anything) &&
      expectEncodeFailure(strictSchema, malformed, anything) &&
      strictSchema.is(malformed).assert(isFalse);

    const fallbackSchema = Schema.union(
      Schema.struct({ kind: Schema.literal("a"), v: Schema.number }),
      Schema.struct({ kind: Schema.object }),
    );
    const fallbackCheck =
      expectDecodeSuccess(fallbackSchema, malformed, malformed) &&
      expectEncodeSuccess(fallbackSchema, malformed, malformed) &&
      fallbackSchema.is(malformed).assert(isTrue);

    const otherTagSchema = Schema.union(
      Schema.struct({ kind: Schema.literal("a"), v: Schema.number }),
      Schema.struct({ other: Schema.literal("match"), kind: Schema.object }),
    );
    const otherInput    = { kind: { toString: 0 }, other: "match" as const };
    const otherTagCheck =
      expectDecodeSuccess(otherTagSchema, otherInput, otherInput) &&
      expectEncodeSuccess(otherTagSchema, otherInput, otherInput) &&
      otherTagSchema.is(otherInput).assert(isTrue);

    return strictCheck && fallbackCheck && otherTagCheck;
  });

  test("supports all literal primitive tag types", () => {
    const schema = Schema.union(
      Schema.struct({ tag: Schema.literal(null), kind: Schema.literal("null") }),
      Schema.struct({ tag: Schema.literal(false), kind: Schema.literal("false") }),
      Schema.struct({ tag: Schema.literal(1n), kind: Schema.literal("bigint") }),
      Schema.struct({ tag: Schema.literal("s"), kind: Schema.literal("string") }),
      Schema.struct({ tag: Schema.literal(2), kind: Schema.literal("number") }),
    );

    const validChecks = [
      { tag: null, kind: "null" as const },
      { tag: false as const, kind: "false" as const },
      { tag: 1n as const, kind: "bigint" as const },
      { tag: "s" as const, kind: "string" as const },
      { tag: 2 as const, kind: "number" as const },
    ]
      .map(
        (item) =>
          expectDecodeSuccess(schema, item, item) &&
          expectEncodeSuccess(schema, item, item) &&
          schema.is(item).assert(isTrue),
      )
      .reduce((a, b) => a && b);

    const badChecks = [
      { tag: "null", kind: "null" },
      { tag: "false", kind: "false" },
      { tag: 1, kind: "bigint" },
      { tag: { toString: 0 }, kind: "string" },
    ]
      .map(
        (bad) =>
          expectDecodeFailure(schema, bad, anything) &&
          expectEncodeFailure(schema, bad, anything) &&
          schema.is(bad).assert(isFalse),
      )
      .reduce((a, b) => a && b);

    return validChecks && badChecks;
  });
});
