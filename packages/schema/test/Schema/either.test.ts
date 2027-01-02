import type { Declaration } from "@fncts/schema/AST";

import { DeclarationError, TypeError } from "@fncts/schema/ParseError";
import { isLeft, isRight, strictEqualTo } from "@fncts/test/control/Assertion";
import { assert } from "vitest";

import { expectDecodeSuccess } from "../utils.js";

suite("Schema either", () => {
  test("decodes a Left value with a valid left payload", () => {
    const schema = Schema.either(Schema.string, Schema.number);

    return expectDecodeSuccess(schema, Either.left("error"), isLeft(strictEqualTo("error")));
  });

  test("decodes a Right value with a valid right payload", () => {
    const schema = Schema.either(Schema.string, Schema.number);

    return expectDecodeSuccess(schema, Either.right(42), isRight(strictEqualTo(42)));
  });

  test("fails decode when outer input is not an Either", () => {
    const schema = Schema.either(Schema.string, Schema.number);

    const result = schema.decode(42);

    Either.concrete(result);
    if (result.isRight()) {
      assert.fail("should be Left");
    }

    return result.left.assert(
      strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42))),
    );
  });

  test("fails decode when Left payload has the wrong type", () => {
    const schema = Schema.either(Schema.string, Schema.number);
    const input  = Either.left(1);

    const result = schema.decode(input);

    Either.concrete(result);
    if (result.isRight()) {
      assert.fail("should be Left");
    }

    return result.left.assert(
      strictEqualTo(DeclarationError(schema.ast as Declaration, input, TypeError(Equatable.anything, 1))),
    );
  });

  test("fails decode when Right payload has the wrong type", () => {
    const schema = Schema.either(Schema.string, Schema.number);
    const input  = Either.right("not a number");

    const result = schema.decode(input);

    Either.concrete(result);
    if (result.isRight()) {
      assert.fail("should be Left");
    }

    return result.left.assert(
      strictEqualTo(DeclarationError(schema.ast as Declaration, input, TypeError(AST.numberKeyword, "not a number"))),
    );
  });
});
