import type { ParseOptions, TypeLiteral } from "@fncts/schema/AST";

import { parserFor } from "@fncts/schema/Parser/interpreter";
import { isJust, isNothing, isRight } from "@fncts/test/control/Assertion";
import { assert } from "vitest";

const encodeCallbackError = ParseError.TypeError(AST.stringKeyword, -1);

const stringToNumber = Schema.string.transformOrFail(
  Schema.number,
  (s) => {
    const n = parseInt(s, 10);
    if (isNaN(n)) {
      return ParseResult.fail(ParseError.TypeError(AST.numberKeyword, s));
    }
    return ParseResult.succeed(n);
  },
  (n) => (n < 0 ? ParseResult.fail(encodeCallbackError) : ParseResult.succeed(String(n))),
);

function expectThrowsFormatted(fn: () => void, expected: ParseError) {
  let caught: unknown;
  try {
    fn();
  } catch (e) {
    caught = e;
  }
  assert.instanceOf(caught, Error);
  assert.strictEqual((caught as Error).message, ParseError.drawTree(expected));
}

suite("Parser public API", () => {
  test("decodeMaybe decodes transformed values and rejects decoded-only input", () => {
    return (
      stringToNumber.decodeMaybe("42").assert(isJust(strictEqualTo(42))) &&
      stringToNumber.decodeMaybe("42").assert(deepEqualTo(stringToNumber.decode("42").toMaybe)) &&
      stringToNumber.decodeMaybe(42).assert(isNothing) &&
      stringToNumber.decodeMaybe(42).assert(deepEqualTo(stringToNumber.decode(42).toMaybe)) &&
      stringToNumber.decodeMaybe("not a number").assert(isNothing) &&
      stringToNumber.decodeMaybe("not a number").assert(deepEqualTo(stringToNumber.decode("not a number").toMaybe))
    );
  });

  test("encodeMaybe encodes transformed values and returns Nothing on encode failures", () => {
    return (
      stringToNumber.encodeMaybe(42).assert(isJust(strictEqualTo("42"))) &&
      stringToNumber.encodeMaybe(42).assert(deepEqualTo(stringToNumber.encode(42).toMaybe)) &&
      stringToNumber.encodeMaybe(-1).assert(isNothing) &&
      stringToNumber.encodeMaybe(-1).assert(deepEqualTo(stringToNumber.encode(-1).toMaybe)) &&
      stringToNumber.encodeMaybe("42" as any).assert(isNothing) &&
      stringToNumber.encodeMaybe("42" as any).assert(deepEqualTo(stringToNumber.encode("42" as any).toMaybe))
    );
  });

  test("asserts validates transformed output values and throws formatted errors", () => {
    const assertNumber: (input: unknown, options?: ParseOptions) => asserts input is number = stringToNumber.asserts;

    assertNumber(42);
    expectThrowsFormatted(() => assertNumber("42"), ParseError.TypeError(AST.numberKeyword, "42"));
  });

  test("handles ordinary primitive schemas for decodeMaybe, encodeMaybe, and asserts", () => {
    const assertString: (input: unknown, options?: ParseOptions) => asserts input is string = Schema.string.asserts;

    assertString("hello");
    expectThrowsFormatted(() => assertString(123), ParseError.TypeError(AST.stringKeyword, 123));

    return (
      Schema.string.decodeMaybe("hello").assert(isJust(strictEqualTo("hello"))) &&
      Schema.string.decodeMaybe(123).assert(isNothing) &&
      Schema.string.encodeMaybe("hello").assert(isJust(strictEqualTo("hello"))) &&
      Schema.string.encodeMaybe(123 as any).assert(isNothing)
    );
  });

  test("forwards parse options for decodeMaybe, encodeMaybe, and asserts", () => {
    const structSchema = Schema.struct({ a: Schema.string });
    const withExtra    = { a: "ok", extra: 1 };
    const assertStruct: (input: unknown, options?: ParseOptions) => asserts input is { a: string } =
      structSchema.asserts;

    expectThrowsFormatted(
      () => assertStruct(withExtra),
      ParseError.TypeLiteralError(
        structSchema.ast as TypeLiteral,
        withExtra,
        Vector(ParseError.KeyError(AST.createLiteral("extra"), "extra", ParseError.UnexpectedError(1))),
        { a: "ok" },
      ),
    );
    assertStruct(withExtra, { isUnexpectedAllowed: true });

    return (
      structSchema.decodeMaybe(withExtra).assert(isNothing) &&
      structSchema.decodeMaybe(withExtra, { isUnexpectedAllowed: true }).assert(isJust(deepEqualTo({ a: "ok" }))) &&
      structSchema.encodeMaybe(withExtra).assert(isNothing) &&
      structSchema.encodeMaybe(withExtra, { isUnexpectedAllowed: true }).assert(isJust(deepEqualTo({ a: "ok" })))
    );
  });

  test("parserFor reuses parsers per direction regardless of first lookup order", () => {
    const makeTransform = () =>
      Schema.string.transform(
        Schema.number,
        (s) => parseInt(s, 10),
        (n) => String(n),
      );

    const astDecodeFirst = makeTransform().ast;
    const decodeFirst1   = parserFor(astDecodeFirst, true);
    const decodeFirst2   = parserFor(astDecodeFirst, true);
    const encodeSecond1  = parserFor(astDecodeFirst, false);
    const encodeSecond2  = parserFor(astDecodeFirst, false);

    const astEncodeFirst = makeTransform().ast;
    const encodeFirst1   = parserFor(astEncodeFirst, false);
    const encodeFirst2   = parserFor(astEncodeFirst, false);
    const decodeSecond1  = parserFor(astEncodeFirst, true);
    const decodeSecond2  = parserFor(astEncodeFirst, true);

    return (
      decodeFirst1.assert(strictEqualTo(decodeFirst2)) &&
      encodeSecond1.assert(strictEqualTo(encodeSecond2)) &&
      decodeFirst1("42").assert(isRight(strictEqualTo(42))) &&
      encodeSecond1(42).assert(isRight(strictEqualTo("42"))) &&
      encodeFirst1.assert(strictEqualTo(encodeFirst2)) &&
      decodeSecond1.assert(strictEqualTo(decodeSecond2)) &&
      encodeFirst1(42).assert(isRight(strictEqualTo("42"))) &&
      decodeSecond1("42").assert(isRight(strictEqualTo(42)))
    );
  });
});
