import type { TypeLiteral } from "@fncts/schema/AST";

import { KeyError, MissingError, TypeError, TypeLiteralError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema pick", () => {
  test("decodes a struct containing multiple picked keys", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
      c: Schema.boolean,
    }).pick("a", "c");

    return expectDecodeSuccess(schema, { a: 42, c: true }, { a: 42, c: true });
  });

  test("decodes a struct containing a single picked key", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).pick("a");

    return expectDecodeSuccess(schema, { a: 42 }, { a: 42 });
  });

  test("fails decode when a picked field has the wrong type", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
      c: Schema.boolean,
    }).pick("a", "c");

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

  test("fails decode when a picked required field is missing", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).pick("a");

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
    }).pick("a");

    return expectDecodeSuccess(schema, { a: 42, b: "hello", c: "extra" }, { a: 42 }, { isUnexpectedAllowed: true });
  });
});
