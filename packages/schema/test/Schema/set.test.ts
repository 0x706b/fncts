import type { Declaration, Transform } from "@fncts/schema/AST";

import { DeclarationError, IterableError, KeyError, TransformationError, TypeError } from "@fncts/schema/ParseError";
import { set } from "@fncts/schema/Schema/api/set";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema set", () => {
  test("static set registrations do not collide with map registrations", () => {
    const values    = new Set(["a", "b"]);
    const fromArray = Schema.setFromArray(Schema.string);
    return (
      expectDecodeSuccess(Schema.set(Schema.string), values, values) &&
      expectDecodeSuccess(fromArray, ["a", "b"], values) &&
      expectEncodeSuccess(fromArray, values, ["a", "b"]) &&
      expectDecodeSuccess(Schema.map(Schema.string, Schema.number), new Map([["a", 1]]), new Map([["a", 1]]))
    );
  });

  test("decodes a Set of strings", () => {
    const schema = set(Schema.string);
    const input  = new Set(["a", "b", "c"]);

    return expectDecodeSuccess(schema, input, input);
  });

  test("fails decode when outer input is not a Set", () => {
    const schema = set(Schema.string);

    return expectDecodeFailure(
      schema,
      42,
      strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42))),
    );
  });

  test("fails decode when a Set member is invalid", () => {
    const schema = set(Schema.string);
    const input  = new Set<unknown>(["a", 1, "c"]);

    return expectDecodeFailure(
      schema,
      input,
      strictEqualTo(
        DeclarationError(
          schema.ast as Declaration,
          input,
          IterableError(
            Equatable.anything,
            input,
            Vector(KeyError(AST.stringKeyword, 1, TypeError(AST.stringKeyword, 1))),
          ),
        ),
      ),
    );
  });

  test("fails decode with all invalid Set members when allErrors is true", () => {
    const schema = set(Schema.string);
    const input  = new Set<unknown>([1, 2, "c"]);

    return expectDecodeFailure(
      schema,
      input,
      strictEqualTo(
        DeclarationError(
          schema.ast as Declaration,
          input,
          IterableError(
            Equatable.anything,
            input,
            Vector(
              KeyError(AST.stringKeyword, 1, TypeError(AST.stringKeyword, 1)),
              KeyError(AST.stringKeyword, 2, TypeError(AST.stringKeyword, 2)),
            ),
          ),
        ),
      ),
      { allErrors: true },
    );
  });

  test("encodes Set members with the child encoder and reports the failing member and cause", () => {
    const cause          = TypeError(AST.stringKeyword, -1);
    const stringToNumber = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n < 0 ? ParseResult.fail(cause) : ParseResult.succeed(String(n))),
    );
    const schema  = set(stringToNumber);
    const valid   = new Set([1, 2]);
    const invalid = new Set([1, -1]);

    return (
      expectEncodeSuccess(schema, valid, new Set(["1", "2"])) &&
      expectEncodeFailure(
        schema,
        invalid,
        strictEqualTo(
          DeclarationError(
            schema.ast as Declaration,
            invalid,
            IterableError(
              Equatable.anything,
              invalid,
              Vector(
                KeyError(
                  stringToNumber.ast,
                  -1,
                  TransformationError(stringToNumber.ast as Transform, -1, "Transformation", cause),
                ),
              ),
            ),
          ),
        ),
      )
    );
  });
});
