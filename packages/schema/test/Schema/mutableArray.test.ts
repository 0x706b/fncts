import type { Tuple } from "@fncts/schema/AST";

import { IndexError, TupleError, TypeError } from "@fncts/schema/ParseError";
import { assert } from "vitest";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema mutableArray", () => {
  test("decodes a mutable array of strings", () => {
    const schema = Schema.mutableArray(Schema.string);

    return expectDecodeSuccess(schema, ["a", "b", "c"], ["a", "b", "c"]);
  });

  test("decodes an empty mutable array of numbers", () => {
    const schema = Schema.mutableArray(Schema.number);

    return expectDecodeSuccess(schema, [], []);
  });

  test("fails decode when mutableArray input is not an array", () => {
    const schema = Schema.mutableArray(Schema.string);

    return expectDecodeFailure(schema, "not an array", TypeError(AST.unknownArray, "not an array"));
  });

  test("fails decode when a mutableArray element has the wrong type", () => {
    const schema = Schema.mutableArray(Schema.number);

    return expectDecodeFailure(
      schema,
      [1, "two", 3],
      TupleError(schema.ast as Tuple, [1, "two", 3], Vector(IndexError(1, TypeError(AST.numberKeyword, "two"))), [1]),
    );
  });

  test("returns mutable array", () => {
    const schema = Schema.mutableArray(Schema.number);

    const result = schema.decode([1, 2, 3]).match(
      () => {
        throw new Error("should succeed");
      },
      (a) => a,
    );

    assert.isTrue(Array.isArray(result));
  });
});
