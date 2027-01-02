import { ASTTag } from "@fncts/schema/AST";
import { deriveValidation } from "@fncts/schema/Schema/derivations";
import { isRight, strictEqualTo } from "@fncts/test/control/Assertion";
import { assert } from "vitest";

import { expectDecodeFailure, expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

type NonEmptyString = string & Brand.Valid<string, "NonEmpty">;

suite("Schema derivations", () => {
  /** @@ implicit local */
  const nonZero: Validation<number, "NonZero"> = Validation((n: number) => n !== 0, "NonZero");
  /** @@ implicit local */
  const nonEmpty: Validation<string, "NonEmpty"> = Validation((s: string) => s.length > 0, "NonEmpty");
  /** @@ implicit local */
  const positive: Validation<number, "Positive"> = Validation((n: number) => n > 0, "Positive");
  void nonZero;
  void nonEmpty;
  test("derived validations reject invalid base inputs before predicates", () => {
    const number = Derive<Schema<number & Brand.Valid<number, "NonZero">>>();
    const string = Derive<Schema<NonEmptyString>>();
    assert.isTrue(number.decode("abc").isLeft());
    assert.isTrue(number.decode(0).isLeft());
    assert.isTrue(number.decode(1).isRight());
    assert.isTrue(string.decode(null).isLeft());
    assert.isTrue(string.decode("").isLeft());
    assert.isTrue(string.decode("a").isRight());
  });

  test("derived validations retain every failed brand with allErrors", () => {
    const schema   = Derive<Schema<number & Brand.Valid<number, "NonZero"> & Brand.Valid<number, "Positive">>>();
    const ast: AST = schema.ast;
    ast.concrete();
    assert.strictEqual(ast._tag, ASTTag.Validation);
    if (ast._tag === ASTTag.Validation) {
      assert.strictEqual(ast.validation.length, 2);
    }
    return (
      expectDecodeFailure(schema, 0, ParseError.TypeError(ast, 0), { allErrors: true }) &&
      expectEncodeFailure(schema, 0, ParseError.TypeError(ast, 0), { allErrors: true })
    );
  });

  test("validation derivation preserves a transformed base on decode and encode", () => {
    const base = Schema.string.transform(
      Schema.number,
      (s) => Number(s),
      (n) => String(n),
    );
    const schema = deriveValidation<number & Brand.Valid<number, "Positive">>(base, { Positive: positive });
    assert.isTrue(schema.decode("-1").isLeft());
    assert.isTrue(schema.encode(-1).isLeft());
    return expectDecodeSuccess(schema, "42", 42) && expectEncodeSuccess(schema, 42, "42");
  });

  test("branded string record, map and hash-map keys decode and encode", () => {
    const record  = Derive<Schema<Record<NonEmptyString, number>>>();
    const map     = Derive<Schema<Map<NonEmptyString, number>>>();
    const hashMap = Derive<Schema<HashMap<NonEmptyString, number>>>();
    const input   = { a: 1 };
    assert.isTrue(record.decode({ "": 1 }).isLeft());
    assert.isTrue(map.decode({ "": 1 }).isLeft());
    assert.isTrue(hashMap.decode({ "": 1 }).isLeft());
    return (
      record
        .decode(input)
        .flatMap(record.encode)
        .assert(isRight(deepEqualTo(input))) &&
      map
        .decode(input)
        .flatMap(map.encode)
        .assert(isRight(deepEqualTo(input))) &&
      hashMap
        .decode(input)
        .flatMap(hashMap.encode)
        .assert(isRight(deepEqualTo(input)))
    );
  });

  test("branded symbol record keys derive and round-trip", () => {
    type NamedSymbol = symbol & Brand.Valid<symbol, "Named">;
    /** @@ implicit local */
    const named: Validation<symbol, "Named"> = Validation((s: symbol) => s.description !== undefined, "Named");
    const schema = Derive<Schema<Record<NamedSymbol, number>>>();
    const symbol = Symbol("key");
    const input  = { [symbol]: 1 };
    const check  = expectDecodeSuccess(schema, input, input);
    assert.deepEqual(schema.encode(input), ParseResult.succeed(input));
    assert.isTrue(schema.decode({ [Symbol()]: 1 }).isLeft());
    return check;
  });

  test("validated union keys round-trip records, maps and hash maps", () => {
    type Key = (string | symbol) & Brand.Valid<string | symbol, "Named">;
    const named: Validation<string | symbol, "Named"> = Validation(
      (key: string | symbol) => typeof key === "symbol" || key.length > 0,
      "Named",
    );
    const key     = deriveValidation<Key>(Schema.union(Schema.string, Schema.symbol), { Named: named });
    const record  = Schema.record(key, Schema.number);
    const map     = Schema.mapFromRecord(key, Schema.number);
    const hashMap = Schema.hashMapFromRecord(key, Schema.number);
    const symbol  = Symbol("key");
    const input   = { a: 1, [symbol]: 2 };
    const check   = expectDecodeSuccess(record, input, input);
    assert.isTrue(record.decode({ "": 1 }).isLeft());
    assert.isTrue(record.encode({ "": 1 }).isLeft());
    assert.isTrue(map.decode({ "": 1 }).isLeft());
    assert.isTrue(hashMap.decode({ "": 1 }).isLeft());
    return (
      check &&
      record
        .decode(input)
        .flatMap(record.encode)
        .assert(isRight(deepEqualTo(input))) &&
      map
        .decode(input)
        .flatMap(map.encode)
        .assert(isRight(deepEqualTo(input))) &&
      hashMap
        .decode(input)
        .flatMap(hashMap.encode)
        .assert(isRight(deepEqualTo(input)))
    );
  });

  test("validated structs support keyof, pick, omit, partial and discriminated unions", () => {
    const base       = Schema.struct({ kind: Schema.literal("a"), value: Schema.number });
    const validation = Validation((a: { kind: "a"; value: number }) => a.value > 0, "PositiveValue" as string);
    const schema     = Schema.fromAST<{ kind: "a"; value: number }>(AST.createValidation(base.ast, Vector(validation)));
    const union      = Schema.union(schema, Schema.struct({ kind: Schema.literal("b"), name: Schema.string }));
    const check      = expectDecodeSuccess(schema.keyof, "kind", "kind") &&
      expectDecodeSuccess(schema.keyof, "value", "value") &&
      expectDecodeSuccess(schema.pick("value"), { value: 1 }, { value: 1 }) &&
      expectDecodeSuccess(schema.omit("value"), { kind: "a" }, { kind: "a" } as const) &&
      expectDecodeSuccess(Schema.fromAST<Partial<{ kind: "a"; value: number }>>(schema.ast.partial), {}, {}) &&
      expectDecodeSuccess(union, { kind: "a", value: 1 }, { kind: "a", value: 1 }) &&
      expectDecodeSuccess(union, { kind: "b", name: "b" }, { kind: "b", name: "b" });
    assert.isTrue(union.decode({ kind: "a", value: 0 }).isLeft());
    assert.isTrue(union.decode({ kind: "c", value: 1 }).isLeft());
    return check;
  });

  test("nested Conc and List transforms round-trip arrays", () => {
    const conc  = Derive<Schema<Conc<Conc<string>>>>();
    const list  = Derive<Schema<List<List<string>>>>();
    const input = [["a", "b"], []];
    return (
      expectDecodeSuccess(conc, input, Conc.from([Conc.from(["a", "b"]), Conc.empty<string>()])) &&
      conc
        .decode(input)
        .flatMap(conc.encode)
        .assert(isRight(deepEqualTo(input))) &&
      expectDecodeSuccess(list, input, List.from([List.from(["a", "b"]), List.empty<string>()])) &&
      list
        .decode(input)
        .flatMap(list.encode)
        .assert(isRight(deepEqualTo(input)))
    );
  });

  test("nested Maybe transforms and Maybe collection fields round-trip", () => {
    const maybe  = Derive<Schema<Maybe<Maybe<string>>>>();
    const struct = Derive<Schema<{ a: Maybe<Conc<string>> }>>();
    const input  = { a: ["a", "b"] };
    return (
      expectDecodeSuccess(maybe, "a", Just(Just("a"))) &&
      maybe
        .decode("a")
        .flatMap(maybe.encode)
        .assert(isRight(strictEqualTo("a"))) &&
      expectDecodeSuccess(maybe, null, Nothing()) &&
      maybe
        .decode(null)
        .flatMap(maybe.encode)
        .assert(isRight(strictEqualTo(null))) &&
      expectDecodeSuccess(struct, input, { a: Just(Conc.from(["a", "b"])) }) &&
      struct
        .decode(input)
        .flatMap(struct.encode)
        .assert(isRight(deepEqualTo(input)))
    );
  });

  test("boolean, bigint, negative-number and null literals derive directly", () => {
    const check =
      expectDecodeSuccess(Derive<Schema<true>>(), true, true) &&
      expectDecodeSuccess(Derive<Schema<false>>(), false, false) &&
      expectDecodeSuccess(Derive<Schema<1n>>(), 1n, 1n) &&
      expectDecodeSuccess(Derive<Schema<-1n>>(), -1n, -1n) &&
      expectDecodeSuccess(Derive<Schema<-42>>(), -42, -42) &&
      expectDecodeSuccess(Derive<Schema<null>>(), null, null);
    assert.deepEqual(Derive<Schema<true>>().encode(true), ParseResult.succeed(true));
    assert.deepEqual(Derive<Schema<false>>().encode(false), ParseResult.succeed(false));
    assert.deepEqual(Derive<Schema<1n>>().encode(1n), ParseResult.succeed(1n));
    assert.deepEqual(Derive<Schema<-1n>>().encode(-1n), ParseResult.succeed(-1n));
    assert.deepEqual(Derive<Schema<-42>>().encode(-42), ParseResult.succeed(-42));
    assert.deepEqual(Derive<Schema<null>>().encode(null), ParseResult.succeed(null));
    assert.strictEqual(Derive<Schema<null>>(), Schema.null);
    return check;
  });

  test("reachable unique-symbol struct keys derive and round-trip", () => {
    const sym: unique symbol = Symbol("key");
    const schema             = Derive<Schema<{ [sym]: number }>>();
    const input              = { [sym]: 1 };
    const check              = expectDecodeSuccess(schema, input, input);
    assert.deepEqual(schema.encode(input), ParseResult.succeed(input));
    return check;
  });

  test("finite symbol-key records and mixed literal keys use struct derivation", () => {
    const first: unique symbol  = Symbol("first");
    const second: unique symbol = Symbol("second");
    const symbols               = Derive<Schema<Record<typeof first | typeof second, number>>>();
    const mixed                 = Derive<Schema<{ a: number; [first]: number }>>();
    const symbolInput           = { [first]: 1, [second]: 2 };
    const mixedInput            = { a: 1, [first]: 2 };
    const check                 = expectDecodeSuccess(symbols, symbolInput, symbolInput) && expectDecodeSuccess(mixed, mixedInput, mixedInput);
    assert.deepEqual(symbols.encode(symbolInput), ParseResult.succeed(symbolInput));
    assert.deepEqual(mixed.encode(mixedInput), ParseResult.succeed(mixedInput));
    assert.isTrue(symbols.decode({ [first]: 1 }).isLeft());
    return check;
  });

  test("broad string indices derive alongside finite symbol keys", () => {
    const symbol: unique symbol = Symbol("key");
    /** @@ implicit local */
    const keySchema: Schema<typeof symbol> = Schema.uniqueSymbol(symbol);
    const schema = Derive<Schema<Record<string | typeof symbol, number>>>();
    const input  = { a: 1, [symbol]: 2 };
    const check  = expectDecodeSuccess(schema, input, input);
    assert.deepEqual(schema.encode(input), ParseResult.succeed(input));
    return check;
  });

  test("branded key members remain records alongside finite symbol keys", () => {
    type NamedSymbol = symbol & Brand.Valid<symbol, "Named">;
    /** @@ implicit local */
    const named: Validation<symbol, "Named"> = Validation((key: symbol) => key.description !== undefined, "Named");
    const symbol: unique symbol              = Symbol("key");
    /** @@ implicit local */
    const keySchema: Schema<typeof symbol> = Schema.uniqueSymbol(symbol);
    const symbols     = Derive<Schema<Record<NamedSymbol | typeof symbol, number>>>();
    const strings     = Derive<Schema<Record<NonEmptyString | typeof symbol, number>>>();
    const symbolInput = { [symbol]: 1, [Symbol("other")]: 2 };
    const stringInput = { a: 1, [symbol]: 2 };
    const check       = expectDecodeSuccess(symbols, symbolInput, symbolInput) && expectDecodeSuccess(strings, stringInput, stringInput);
    assert.deepEqual(symbols.encode(symbolInput), ParseResult.succeed(symbolInput));
    assert.deepEqual(strings.encode(stringInput), ParseResult.succeed(stringInput));
    assert.isTrue(symbols.decode({ [symbol]: 1, [Symbol()]: 2 }).isLeft());
    assert.isTrue(strings.decode({ "": 1, [symbol]: 2 }).isLeft());
    return check;
  });

  test("broad symbol indices remain record derivations alongside strings", () => {
    const schema = Derive<Schema<Record<string | symbol, number>>>();
    const sym    = Symbol("key");
    const input  = { a: 1, [sym]: 2 };
    const check  = expectDecodeSuccess(schema, input, input);
    assert.deepEqual(schema.encode(input), ParseResult.succeed(input));
    return check;
  });

  test("recursive derived Maybe structs show without expanding lazy schemas", () => {
    interface Node {
      value: string;
      next: Maybe<Node>;
    }
    const schema = Derive<Schema<Node>>();
    assert.include(schema.show(), "<lazy schema>");
    return expectDecodeSuccess(schema, { value: "root" }, { value: "root", next: Nothing() });
  });

  test("optional tuple elements accept omitted, present and undefined values", () => {
    const schema = Derive<Schema<[string, number?]>>();
    const check  = expectDecodeSuccess(schema, ["a"], ["a"]) &&
      expectDecodeSuccess(schema, ["a", 1], ["a", 1]) &&
      expectDecodeSuccess(schema, ["a", undefined], ["a", undefined]);
    assert.isTrue(schema.decode([]).isLeft());
    assert.isTrue(schema.decode(["a", "bad"]).isLeft());
    assert.deepEqual(schema.encode(["a"]), ParseResult.succeed(["a"]));
    assert.deepEqual(schema.encode(["a", undefined]), ParseResult.succeed(["a", undefined]));
    return check;
  });

  test("readonly, all-optional and multiple-optional tuples derive", () => {
    const readonly    = Derive<Schema<readonly [string, (number | undefined)?]>>();
    const allOptional = Derive<Schema<[string?, number?]>>();
    const multiple    = Derive<Schema<[string, number?, boolean?]>>();
    return (
      expectDecodeSuccess(readonly, ["a", undefined], ["a", undefined]) &&
      expectDecodeSuccess(allOptional, [], []) &&
      expectDecodeSuccess(allOptional, [undefined, 1], [undefined, 1]) &&
      expectDecodeSuccess(multiple, ["a"], ["a"]) &&
      expectDecodeSuccess(multiple, ["a", 1, true], ["a", 1, true])
    );
  });

  test("optional struct fields derive with and without symbol indices", () => {
    const schema  = Derive<Schema<{ a: string; b?: number }>>();
    const indexed = Derive<Schema<{ a: string; b?: number; [x: symbol]: boolean }>>();
    const symbol  = Symbol("key");
    return (
      expectDecodeSuccess(schema, { a: "a" }, { a: "a" }) &&
      expectDecodeSuccess(schema, { a: "a", b: 1 }, { a: "a", b: 1 }) &&
      expectDecodeSuccess(indexed, { a: "a", [symbol]: true }, { a: "a", [symbol]: true }) &&
      expectDecodeSuccess(indexed, { a: "a", b: 1, [symbol]: true }, { a: "a", b: 1, [symbol]: true })
    );
  });

  test("string, symbol and literal-key records continue to derive", () => {
    const strings  = Derive<Schema<Record<string, number>>>();
    const symbols  = Derive<Schema<Record<symbol, number>>>();
    const literals = Derive<Schema<Record<"a" | "b", number>>>();
    const symbol   = Symbol("key");
    return (
      expectDecodeSuccess(strings, { a: 1 }, { a: 1 }) &&
      expectDecodeSuccess(symbols, { [symbol]: 1 }, { [symbol]: 1 }) &&
      expectDecodeSuccess(literals, { a: 1, b: 2 }, { a: 1, b: 2 })
    );
  });

  test("derived Maybe fields share the struct transform and preserve index signatures", () => {
    const schema = Derive<Schema<{ a: string; b?: number; value: Maybe<number>; [x: symbol]: boolean }>>();
    const symbol = Symbol("key");
    return (
      expectDecodeSuccess(schema, { a: "a", [symbol]: true }, { a: "a", value: Nothing(), [symbol]: true }) &&
      expectDecodeSuccess(
        schema,
        { a: "a", b: 2, value: 1, [symbol]: true },
        { a: "a", b: 2, value: Just(1), [symbol]: true },
      ) &&
      expectEncodeSuccess(schema, { a: "a", value: Nothing(), [symbol]: true }, { a: "a", [symbol]: true }) &&
      expectEncodeSuccess(
        schema,
        { a: "a", b: 2, value: Just(1), [symbol]: true },
        { a: "a", b: 2, value: 1, [symbol]: true },
      )
    );
  });
});
