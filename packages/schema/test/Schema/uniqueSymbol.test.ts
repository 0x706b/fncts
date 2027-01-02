import { expectDecodeFailure, expectDecodeSuccess } from "../utils.js";

suite("Schema uniqueSymbol", () => {
  const sym = Symbol.for("test-symbol");

  test("decodes the matching unique symbol", () => {
    const schema = Schema.uniqueSymbol(sym);

    return expectDecodeSuccess(schema, sym, sym);
  });

  test("fails decode when given a different symbol", () => {
    const schema   = Schema.uniqueSymbol(sym);
    const otherSym = Symbol.for("other-symbol");

    return expectDecodeFailure(schema, otherSym, ParseError.TypeError(schema.ast, otherSym));
  });

  test("fails decode when input is not a symbol", () => {
    const schema = Schema.uniqueSymbol(sym);

    return expectDecodeFailure(schema, "not a symbol", ParseError.TypeError(schema.ast, "not a symbol"));
  });

  test("with annotations", () => {
    const annotatedSym = Symbol.for("annotated-symbol");
    const schema       = Schema.uniqueSymbol(annotatedSym);

    return expectDecodeSuccess(schema, annotatedSym, annotatedSym);
  });
});
