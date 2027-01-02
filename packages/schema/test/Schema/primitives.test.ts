import type { Refinement } from "@fncts/schema/AST";

import { RefinementError, TypeError } from "@fncts/schema/ParseError";

import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema Primitives", () => {
  test("never", () => {
    const schema = Schema.never;
    return expectDecodeFailure(schema, 1, TypeError(schema.ast, 1));
  });

  test("number", () => {
    const schema = Schema.number;
    return expectDecodeSuccess(schema, 1, 1) && expectDecodeFailure(schema, "a", TypeError(schema.ast, "a"));
  });

  test("string", () => {
    const schema = Schema.string;
    return expectDecodeSuccess(schema, "hello", "hello") && expectDecodeFailure(schema, 1, TypeError(schema.ast, 1));
  });

  test("boolean", () => {
    const schema = Schema.boolean;
    return (
      expectDecodeSuccess(schema, true, true) &&
      expectDecodeSuccess(schema, false, false) &&
      expectDecodeFailure(schema, 1, TypeError(schema.ast, 1)) &&
      expectDecodeFailure(schema, 0, TypeError(schema.ast, 0))
    );
  });

  test("bigint", () => {
    const schema = Schema.bigint;
    return (
      expectDecodeSuccess(schema, 1n, 1n) &&
      expectDecodeSuccess(schema, BigInt(1), BigInt(1)) &&
      expectDecodeFailure(schema, 1, TypeError(schema.ast, 1))
    );
  });

  test("any", () => {
    const schema = Schema.any;
    return expectDecodeSuccess(schema, 42, 42);
  });

  test("unknown", () => {
    const schema = Schema.unknown;
    return expectDecodeSuccess(schema, 42, 42);
  });

  test("undefined", () => {
    const schema = Schema.undefined;
    return (
      expectDecodeSuccess(schema, undefined, undefined) &&
      expectDecodeFailure(schema, null, TypeError(schema.ast, null)) &&
      expectDecodeFailure(schema, 42, TypeError(schema.ast, 42)) &&
      expectDecodeFailure(schema, {}, TypeError(schema.ast, {}))
    );
  });

  test("null", () => {
    const schema = Schema.null;
    return (
      expectDecodeSuccess(schema, null, null) &&
      expectDecodeFailure(schema, undefined, TypeError(schema.ast, undefined)) &&
      expectDecodeFailure(schema, 42, TypeError(schema.ast, 42)) &&
      expectDecodeFailure(schema, {}, TypeError(schema.ast, {}))
    );
  });

  test("symbol", () => {
    const schema = Schema.symbol;
    const symbol = Symbol();
    return (
      expectDecodeSuccess(schema, symbol, symbol) &&
      expectDecodeFailure(schema, "symbol", TypeError(schema.ast, "symbol"))
    );
  });

  test("object", () => {
    const schema = Schema.object;
    return (
      expectDecodeSuccess(schema, {}, {}) &&
      expectDecodeSuccess(schema, { a: 1 }, { a: 1 }) &&
      expectDecodeFailure(schema, null, TypeError(schema.ast, null)) &&
      expectDecodeFailure(schema, undefined, TypeError(schema.ast, undefined)) &&
      expectDecodeFailure(schema, 42, TypeError(schema.ast, 42))
    );
  });

  test("date", () => {
    const schema = Schema.date;
    const date   = new Date();
    return (
      expectDecodeSuccess(schema, date, date) &&
      expectDecodeFailure(
        schema,
        date.toISOString(),
        RefinementError(
          schema.ast as Refinement,
          date.toISOString(),
          "From",
          TypeError(schema.ast.getFrom, date.toISOString()),
        ),
      ) &&
      expectDecodeFailure(
        schema,
        {},
        RefinementError(schema.ast as Refinement, {}, "Predicate", TypeError(schema.ast, {})),
      )
    );
  });
});
