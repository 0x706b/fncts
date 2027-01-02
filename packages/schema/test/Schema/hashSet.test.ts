import type { Declaration, Transform } from "@fncts/schema/AST";

import { DeclarationError, IterableError, KeyError, TransformationError, TypeError } from "@fncts/schema/ParseError";
import { hashSet } from "@fncts/schema/Schema/api/hashSet";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema hashSet", () => {
  test("decodes a HashSet of strings", () => {
    const schema = hashSet(Schema.string);
    const input  = HashSet.from(["a", "b", "c"]);

    return expectDecodeSuccess(schema, input, input);
  });

  test("fails decode when outer input is not a HashSet", () => {
    const schema = hashSet(Schema.string);

    return expectDecodeFailure(
      schema,
      42,
      strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42))),
    );
  });

  test("fails decode when a HashSet member is invalid", () => {
    const schema = hashSet(Schema.string);
    const input  = HashSet.from<unknown>(["a", 1, "c"]);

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

  test("fails decode with all invalid HashSet members when allErrors is true", () => {
    const schema = hashSet(Schema.string);
    const input  = HashSet.from<unknown>([1, 2, "c"]);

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

  test("encodes HashSet members with the child encoder and reports the failing member and cause", () => {
    const cause          = TypeError(AST.stringKeyword, -1);
    const stringToNumber = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n < 0 ? ParseResult.fail(cause) : ParseResult.succeed(String(n))),
    );
    const schema  = hashSet(stringToNumber);
    const valid   = HashSet.from([1, 2]);
    const invalid = HashSet.from([-1]);

    return (
      expectEncodeSuccess(schema, valid, HashSet.from(["1", "2"])) &&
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
