import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema enum", () => {
  enum Direction {
    Up = "UP",
    Down = "DOWN",
    Left = "LEFT",
    Right = "RIGHT",
  }

  test("decodes valid string enum values", () => {
    const schema = Schema.enum(Direction);

    return (
      expectDecodeSuccess(schema, Direction.Up, Direction.Up) &&
      expectDecodeSuccess(schema, Direction.Down, Direction.Down) &&
      expectDecodeSuccess(schema, Direction.Left, Direction.Left) &&
      expectDecodeSuccess(schema, Direction.Right, Direction.Right)
    );
  });

  test("fails decode for an unknown string enum value", () => {
    const schema = Schema.enum(Direction);

    return expectDecodeFailure(schema, "INVALID", ParseError.TypeError(schema.ast, "INVALID"));
  });

  test("fails decode when string enum receives a number", () => {
    const schema = Schema.enum(Direction);

    return expectDecodeFailure(schema, 42, ParseError.TypeError(schema.ast, 42));
  });

  enum NumericStatus {
    Active = 1,
    Inactive = 0,
    Pending = 2,
  }

  test("decodes valid numeric enum values", () => {
    const schema = Schema.enum(NumericStatus);

    return (
      expectDecodeSuccess(schema, NumericStatus.Active, NumericStatus.Active) &&
      expectDecodeSuccess(schema, NumericStatus.Inactive, NumericStatus.Inactive) &&
      expectDecodeSuccess(schema, NumericStatus.Pending, NumericStatus.Pending)
    );
  });

  test("fails decode for an unknown numeric enum value", () => {
    const schema = Schema.enum(NumericStatus);

    return expectDecodeFailure(schema, 99, ParseError.TypeError(schema.ast, 99));
  });
});
