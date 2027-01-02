import type { Refinement } from "@fncts/schema/AST";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeSuccess } from "../utils.js";

suite("Schema filter", () => {
  test("decodes positive numbers matching the filter predicate", () => {
    const schema = Schema.number.filter((n): n is number => n > 0);

    return (
      expectDecodeSuccess(schema, 1, 1) && expectDecodeSuccess(schema, 42, 42) && expectDecodeSuccess(schema, 0.5, 0.5)
    );
  });

  test("fails decode at the Predicate stage when filter predicate rejects a number", () => {
    const schema = Schema.number.filter((n): n is number => n > 0);

    return (
      expectDecodeFailure(
        schema,
        -1,
        ParseError.RefinementError(schema.ast as Refinement, -1, "Predicate", ParseError.TypeError(schema.ast, -1)),
      ) &&
      expectDecodeFailure(
        schema,
        0,
        ParseError.RefinementError(schema.ast as Refinement, 0, "Predicate", ParseError.TypeError(schema.ast, 0)),
      )
    );
  });

  test("fails decode at the From stage when filter input is not a number", () => {
    const schema = Schema.number.filter((n): n is number => n > 0);

    return expectDecodeFailure(
      schema,
      "not a number",
      ParseError.RefinementError(
        schema.ast as Refinement,
        "not a number",
        "From",
        ParseError.TypeError(AST.numberKeyword, "not a number"),
      ),
    );
  });

  test("encode runs each filter occurrence once", () => {
    let singleCalls = 0;
    const single    = Schema.number.filter((n): n is number => {
      singleCalls++;
      return n > 0;
    });
    const singleCheck = expectEncodeSuccess(single, 1, 1) && singleCalls.assert(strictEqualTo(1));

    let chainCalls             = 0;
    const order: Array<number> = [];
    let chain: Schema<number>  = Schema.number;
    for (let i = 0; i < 12; i++) {
      const idx = i;
      chain     = chain.filter((n): n is number => {
        chainCalls++;
        order.push(idx);
        return n > 0;
      });
    }
    const chainCheck =
      expectEncodeSuccess(chain, 5, 5) &&
      chainCalls.assert(strictEqualTo(12)) &&
      order.assert(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));

    let repeatedCalls = 0;
    const pred        = (n: number): n is number => {
      repeatedCalls++;
      return n > 0;
    };
    const repeated      = Schema.number.filter(pred).filter(pred);
    const repeatedCheck = expectEncodeSuccess(repeated, 2, 2) && repeatedCalls.assert(strictEqualTo(2));

    return singleCheck && chainCheck && repeatedCheck;
  });
});
