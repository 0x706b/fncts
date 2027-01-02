import type { Tuple } from "@fncts/schema/AST";

import { IndexError, TupleError, TypeError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Array Schema", () => {
  test("decodes an array of strings", () => {
    const schema = Schema.string.array;
    return expectDecodeSuccess(schema, ["a", "b", "c"], ["a", "b", "c"]);
  });
  test("fails decode for non-array input and reports all invalid element indices", () => {
    const schema = Schema.string.array;

    return (
      expectDecodeFailure(schema, 0, TypeError(AST.unknownArray, 0)) &&
      expectDecodeFailure(
        schema,
        [1, 2, 3],
        TupleError(
          schema.ast as Tuple,
          [1, 2, 3],
          Vector(
            IndexError(0, TypeError(AST.stringKeyword, 1)),
            IndexError(1, TypeError(AST.stringKeyword, 2)),
            IndexError(2, TypeError(AST.stringKeyword, 3)),
          ),
        ),
        { allErrors: true },
      )
    );
  });
});
