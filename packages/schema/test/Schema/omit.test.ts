import type { TypeLiteral } from "@fncts/schema/AST";

import { KeyError, MissingError, TypeError, TypeLiteralError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema omit", () => {
  test("decodes a three-field struct with one omitted key", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
      c: Schema.boolean,
    }).omit("b");

    return expectDecodeSuccess(schema, { a: 42, c: true }, { a: 42, c: true });
  });

  test("decodes a two-field struct with one omitted key", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).omit("b");

    return expectDecodeSuccess(schema, { a: 42 }, { a: 42 });
  });

  test("decodes a struct with multiple omitted keys", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
      c: Schema.boolean,
    }).omit("b", "c");

    return expectDecodeSuccess(schema, { a: 42 }, { a: 42 });
  });

  test("fails decode when a remaining field after omit has the wrong type", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
      c: Schema.boolean,
    }).omit("b");

    return expectDecodeFailure(
      schema,
      { a: "not a number", c: true },
      TypeLiteralError(
        schema.ast as TypeLiteral,
        { a: "not a number", c: true },
        Vector(KeyError(AST.createLiteral("a"), "a", TypeError(AST.numberKeyword, "not a number"))),
        { c: true },
      ),
    );
  });

  test("fails decode when a required remaining field after omit is missing", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).omit("b");

    return expectDecodeFailure(
      schema,
      {},
      TypeLiteralError(
        schema.ast as TypeLiteral,
        {},
        Vector(KeyError(AST.createLiteral("a"), "a", new MissingError())),
      ),
    );
  });

  test("ignores extra fields in input", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).omit("b");

    return expectDecodeSuccess(schema, { a: 42, c: "extra" }, { a: 42 }, { isUnexpectedAllowed: true });
  });
});
