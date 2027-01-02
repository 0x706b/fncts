import type { Declaration, Transform } from "@fncts/schema/AST";

import { DeclarationError, IndexError, IterableError, TransformationError, TypeError } from "@fncts/schema/ParseError";
import { conc } from "@fncts/schema/Schema/api/conc";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema conc", () => {
  test("decodes a Conc of strings", () => {
    const schema = conc(Schema.string);
    const input  = Conc.from(["a", "b", "c"]);

    return expectDecodeSuccess(schema, input, input);
  });

  test("fails decode when outer input is not a Conc", () => {
    const schema = conc(Schema.string);

    return expectDecodeFailure(
      schema,
      42,
      strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42))),
    );
  });

  test("fails decode when a Conc element is invalid", () => {
    const schema = conc(Schema.string);
    const input  = Conc.from(["a", 1, "c"]);

    return expectDecodeFailure(
      schema,
      input,
      strictEqualTo(
        DeclarationError(
          schema.ast as Declaration,
          input,
          IterableError(Equatable.anything, input, Vector(IndexError(1, TypeError(AST.stringKeyword, 1)))),
        ),
      ),
    );
  });

  test("fails decode with all invalid Conc element indices when allErrors is true", () => {
    const schema = conc(Schema.string);
    const input  = Conc.from([1, 2, "c"]);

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
            Vector(IndexError(0, TypeError(AST.stringKeyword, 1)), IndexError(1, TypeError(AST.stringKeyword, 2))),
          ),
        ),
      ),
      { allErrors: true },
    );
  });

  test("encodes Conc elements with the child encoder and reports the failing index and cause", () => {
    const cause          = TypeError(AST.stringKeyword, -1);
    const stringToNumber = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n < 0 ? ParseResult.fail(cause) : ParseResult.succeed(String(n))),
    );
    const schema  = conc(stringToNumber);
    const valid   = Conc.from([1, 2]);
    const invalid = Conc.from([1, -1, 2]);

    return (
      expectEncodeSuccess(schema, valid, Conc.from(["1", "2"])) &&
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
              Vector(IndexError(1, TransformationError(stringToNumber.ast as Transform, -1, "Transformation", cause))),
            ),
          ),
        ),
      )
    );
  });
});
