import type { Literal, Union } from "@fncts/schema/AST";

import { TypeError, UnionError, UnionMemberError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema literal", () => {
  test("decodes a matching single string literal", () => {
    const schema = Schema.literal("hello");

    return expectDecodeSuccess(schema, "hello", "hello");
  });

  test("decodes any member of a string literal union", () => {
    const schema = Schema.literal("a", "b", "c");

    return (
      expectDecodeSuccess(schema, "a", "a") &&
      expectDecodeSuccess(schema, "b", "b") &&
      expectDecodeSuccess(schema, "c", "c")
    );
  });

  test("decodes any member of a numeric literal union", () => {
    const schema = Schema.literal(1, 2, 3);

    return expectDecodeSuccess(schema, 1, 1) && expectDecodeSuccess(schema, 2, 2) && expectDecodeSuccess(schema, 3, 3);
  });

  test("decodes any member of a mixed literal union", () => {
    const schema = Schema.literal("a", 1, true, null);

    return (
      expectDecodeSuccess(schema, "a", "a") &&
      expectDecodeSuccess(schema, 1, 1) &&
      expectDecodeSuccess(schema, true, true) &&
      expectDecodeSuccess(schema, null, null)
    );
  });

  test("fails decode when string is not in the literal union", () => {
    const schema = Schema.literal("a", "b");

    return expectDecodeFailure(
      schema,
      "c",
      UnionError(
        schema.ast as Union,
        "c",
        Vector(
          UnionMemberError(AST.createLiteral("a"), TypeError(AST.createLiteral("a"), "c")),
          UnionMemberError(AST.createLiteral("b"), TypeError(AST.createLiteral("b"), "c")),
        ),
      ),
    );
  });

  test("fails decode when input type does not match any literal", () => {
    const schema = Schema.literal("a", "b");

    return expectDecodeFailure(
      schema,
      42,
      UnionError(
        schema.ast as Union,
        42,
        Vector(
          UnionMemberError(AST.createLiteral("a"), TypeError(AST.createLiteral("a"), 42)),
          UnionMemberError(AST.createLiteral("b"), TypeError(AST.createLiteral("b"), 42)),
        ),
      ),
    );
  });

  test("fails decode when undefined is passed for a null literal", () => {
    const schema = Schema.literal(null);

    return expectDecodeFailure(schema, undefined, TypeError(AST.createLiteral(null), undefined));
  });
});
