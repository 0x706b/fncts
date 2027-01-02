import type { TypeLiteral, Union } from "@fncts/schema/AST";

import { KeyError, TypeError, TypeLiteralError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema extend", () => {
  test("decodes an object matching a single extended struct", () => {
    const base = Schema.struct({
      a: Schema.number,
    });
    const schema = base.extend(Schema.struct({ b: Schema.string }));

    return expectDecodeSuccess(schema, { a: 42, b: "hello" }, { a: 42, b: "hello" });
  });

  test("decodes an object matching chained struct extensions", () => {
    const base   = Schema.struct({ a: Schema.number });
    const schema = base.extend(Schema.struct({ b: Schema.string })).extend(Schema.struct({ c: Schema.boolean }));

    return expectDecodeSuccess(schema, { a: 1, b: "x", c: true }, { a: 1, b: "x", c: true });
  });

  test("fails decode when an extended field has the wrong type", () => {
    const base   = Schema.struct({ a: Schema.number });
    const schema = base.extend(Schema.struct({ b: Schema.string }));

    return expectDecodeFailure(
      schema,
      { a: 42, b: 123 },
      TypeLiteralError(
        schema.ast as TypeLiteral,
        { a: 42, b: 123 },
        Vector(KeyError(AST.createLiteral("b"), "b", TypeError(AST.stringKeyword, 123))),
        { a: 42 },
      ),
    );
  });

  test("fails decode when a required extended field is missing", () => {
    const base   = Schema.struct({ a: Schema.number });
    const schema = base.extend(Schema.struct({ b: Schema.string }));

    return expectDecodeFailure(
      schema,
      { a: 42 },
      TypeLiteralError(
        schema.ast as TypeLiteral,
        { a: 42 },
        Vector(KeyError(AST.createLiteral("b"), "b", ParseError.MissingError)),
        { a: 42 },
      ),
    );
  });

  test("fails decode when input to an extended struct is not an object", () => {
    const base   = Schema.struct({ a: Schema.number });
    const schema = base.extend(Schema.struct({ b: Schema.string }));

    return expectDecodeFailure(schema, 42, TypeError(AST.unknownRecord, 42));
  });
});
