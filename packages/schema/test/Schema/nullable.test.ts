import type { Union } from "@fncts/schema/AST";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Nullable Schema", () => {
  test("decodes string and null values for a nullable string schema", () => {
    const schema = Schema.string.nullable;

    return expectDecodeSuccess(schema, "hello", "hello") && expectDecodeSuccess(schema, null, null);
  });

  test("fails decode when nullable string receives a number or undefined", () => {
    const schema = Schema.string.nullable;

    return (
      expectDecodeFailure(
        schema,
        42,
        ParseError.UnionError(
          schema.ast as Union,
          42,
          Vector(
            ParseError.UnionMemberError(AST.createLiteral(null), ParseError.TypeError(AST.createLiteral(null), 42)),
            ParseError.UnionMemberError(AST.stringKeyword, ParseError.TypeError(AST.stringKeyword, 42)),
          ),
        ),
      ) &&
      expectDecodeFailure(
        schema,
        undefined,
        ParseError.UnionError(
          schema.ast as Union,
          undefined,
          Vector(
            ParseError.UnionMemberError(
              AST.createLiteral(null),
              ParseError.TypeError(AST.createLiteral(null), undefined),
            ),
            ParseError.UnionMemberError(AST.stringKeyword, ParseError.TypeError(AST.stringKeyword, undefined)),
          ),
        ),
      )
    );
  });
});
