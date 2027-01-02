import type { Declaration } from "@fncts/schema/AST";

import { DeclarationError, TypeError } from "@fncts/schema/ParseError";
import { isJust, isNothing } from "@fncts/test/control/Assertion";

import { expectDecodeFailure } from "../utils.js";

suite("Schema maybe", () => {
  test("decodes a Just value with a valid number payload", () => {
    const schema = Schema.maybe(Schema.number);

    const result = schema.decode(Just(42)).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    return result.assert(isJust(strictEqualTo(42)));
  });

  test("decodes Nothing for a maybe number schema", () => {
    const schema = Schema.maybe(Schema.number);

    const result = schema.decode(Nothing()).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    return result.assert(isNothing);
  });

  test("fails decode when outer input is not a Maybe", () => {
    const schema = Schema.maybe(Schema.number);

    return expectDecodeFailure(
      schema,
      42,
      strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42))),
    );
  });

  test("fails decode when Just payload has the wrong type", () => {
    const schema = Schema.maybe(Schema.number);
    const input  = Just("not a number");
    return expectDecodeFailure(
      schema,
      input,
      DeclarationError(schema.ast as Declaration, input, TypeError(AST.numberKeyword, "not a number")),
    );
  });
});
