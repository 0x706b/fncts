import type { Declaration, Transform } from "@fncts/schema/AST";

import { DeclarationError, IterableError, KeyError, TransformationError, TypeError } from "@fncts/schema/ParseError";
import { hashMap } from "@fncts/schema/Schema/api/hashMap";
import { isRight } from "@fncts/test/control/Assertion";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema hashMap", () => {
  test("record transforms preserve string and symbol entries", () => {
    const symbol = Symbol("key");
    const schema = Schema.hashMapFromRecord(Schema.union(Schema.string, Schema.symbol), Schema.number);
    const input  = { a: 1, [symbol]: 2 };
    return (
      expectDecodeSuccess(
        schema,
        input,
        HashMap.from<string | symbol, number>([
          ["a", 1],
          [symbol, 2],
        ]),
      ) &&
      schema
        .decode(input)
        .flatMap(schema.encode)
        .assert(isRight(deepEqualTo(input)))
    );
  });

  test("derived symbol hash maps round-trip", () => {
    const symbol = Symbol("key");
    const schema = Derive<Schema<HashMap<symbol, number>>>();
    const input  = { [symbol]: 1 };
    return (
      expectDecodeSuccess(schema, input, HashMap.from([[symbol, 1]])) &&
      schema
        .decode(input)
        .flatMap(schema.encode)
        .assert(isRight(deepEqualTo(input)))
    );
  });

  test("decodes a HashMap of string keys to number values", () => {
    const schema = hashMap(Schema.string, Schema.number);
    const input  = HashMap.from<string, number>([
      ["a", 1],
      ["b", 2],
    ]);

    return expectDecodeSuccess(schema, input, input);
  });

  test("fails decode when outer input is not a HashMap", () => {
    const schema = hashMap(Schema.string, Schema.number);

    return expectDecodeFailure(
      schema,
      42,
      strictEqualTo(DeclarationError(schema.ast as Declaration, 42, TypeError(Equatable.anything, 42))),
    );
  });

  test("fails decode when a HashMap key is invalid", () => {
    const schema = hashMap(Schema.string, Schema.number);
    const input  = HashMap.from<unknown, number>([
      [1, 1],
      ["b", 2],
    ]);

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

  test("fails decode when a HashMap value is invalid", () => {
    const schema = hashMap(Schema.string, Schema.number);
    const input  = HashMap.from<string, unknown>([
      ["a", "one"],
      ["b", 2],
    ]);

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
            Vector(KeyError(AST.stringKeyword, "a", TypeError(AST.numberKeyword, "one"))),
          ),
        ),
      ),
    );
  });

  test("fails decode with all invalid HashMap keys and values when allErrors is true", () => {
    const schema = hashMap(Schema.string, Schema.number);
    const input  = HashMap.from<unknown, unknown>([
      [1, "one"],
      ["b", "two"],
    ]);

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
              KeyError(AST.stringKeyword, 1, TypeError(AST.numberKeyword, "one")),
              KeyError(AST.stringKeyword, "b", TypeError(AST.numberKeyword, "two")),
            ),
          ),
        ),
      ),
      { allErrors: true },
    );
  });

  test("encodes HashMap entries with child encoders and distinguishes key and value failures", () => {
    const keyCause   = TypeError(AST.stringKeyword, -1);
    const valueCause = TypeError(AST.stringKeyword, -2);
    const keySchema  = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n === -1 ? ParseResult.fail(keyCause) : ParseResult.succeed(String(n))),
    );
    const valueSchema = Schema.string.transformOrFail(
      Schema.number,
      (s) => ParseResult.succeed(parseInt(s, 10)),
      (n) => (n === -2 ? ParseResult.fail(valueCause) : ParseResult.succeed(String(n))),
    );
    const schema   = hashMap(keySchema, valueSchema);
    const valid    = HashMap.from<number, number>([[1, 10]]);
    const badKey   = HashMap.from<number, number>([[-1, 10]]);
    const badValue = HashMap.from<number, number>([[1, -2]]);

    return (
      expectEncodeSuccess(schema, valid, HashMap.from<string, string>([["1", "10"]])) &&
      expectEncodeFailure(
        schema,
        badKey,
        strictEqualTo(
          DeclarationError(
            schema.ast as Declaration,
            badKey,
            IterableError(
              Equatable.anything,
              badKey,
              Vector(
                KeyError(
                  keySchema.ast,
                  -1,
                  TransformationError(keySchema.ast as Transform, -1, "Transformation", keyCause),
                ),
              ),
            ),
          ),
        ),
      ) &&
      expectEncodeFailure(
        schema,
        badValue,
        strictEqualTo(
          DeclarationError(
            schema.ast as Declaration,
            badValue,
            IterableError(
              Equatable.anything,
              badValue,
              Vector(
                KeyError(
                  keySchema.ast,
                  1,
                  TransformationError(valueSchema.ast as Transform, -2, "Transformation", valueCause),
                ),
              ),
            ),
          ),
        ),
      )
    );
  });
});
