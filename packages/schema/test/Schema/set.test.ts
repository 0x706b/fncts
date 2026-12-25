import type { Declaration } from "@fncts/schema/AST";

import { DeclarationError, IterableError, KeyError, TypeError } from "@fncts/schema/ParseError";
import { set } from "@fncts/schema/Schema/api/set";
import { deepEqualTo, isLeft, isRight, strictEqualTo } from "@fncts/test/control/Assertion";

suite("Schema set", () => {
  test("static set registrations do not collide with map registrations", () => {
    const values    = new Set(["a", "b"]);
    const fromArray = Schema.setFromArray(Schema.string);
    return (
      Schema.set(Schema.string)
        .decode(values)
        .assert(isRight(deepEqualTo(values))) &&
      fromArray.decode(["a", "b"]).assert(isRight(deepEqualTo(values))) &&
      fromArray.encode(values).assert(isRight(deepEqualTo(["a", "b"]))) &&
      Schema.map(Schema.string, Schema.number)
        .decode(new Map([["a", 1]]))
        .assert(isRight(deepEqualTo(new Map([["a", 1]]))))
    );
  });

  test("success", () => {
    const schema = set(Schema.string);
    const input  = new Set(["a", "b", "c"]);

    return schema.decode(input).assert(isRight(deepEqualTo(input)));
  });

  test("failure - wrong outer type", () => {
    const schema = set(Schema.string);

    return schema
      .decode(42)
      .assert(
        isLeft(strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42)))),
      );
  });

  test("failure - invalid member", () => {
    const schema = set(Schema.string);
    const input  = new Set<unknown>(["a", 1, "c"]);

    return schema
      .decode(input)
      .assert(
        isLeft(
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
        ),
      );
  });

  test("failure - multiple invalid members", () => {
    const schema = set(Schema.string);
    const input  = new Set<unknown>([1, 2, "c"]);

    return schema
      .decode(input, { allErrors: true })
      .assert(
        isLeft(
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
        ),
      );
  });
});
