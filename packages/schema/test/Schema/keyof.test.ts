import { expectDecodeSuccess } from "../utils.js";

suite("Schema keyof", () => {
  test("decodes property names of a struct keyof schema", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).keyof;

    return expectDecodeSuccess(schema, "a", "a") && expectDecodeSuccess(schema, "b", "b");
  });

  test("fails decode when string is not a key of the struct", () => {
    const schema = Schema.struct({
      a: Schema.number,
      b: Schema.string,
    }).keyof;

    const result = schema.decode("c").match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(11));
  });

  test("fails decode when keyof input is not a string", () => {
    const schema = Schema.struct({
      a: Schema.number,
    }).keyof;

    const result = schema.decode(42).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(1));
  });
});
