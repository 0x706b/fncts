import { assert } from "vitest";

suite("Eq interpreter", () => {
  test("index signatures reject extra keys in both directions, including undefined values", () => {
    const symbol = Symbol("extra");
    const schema = Schema.struct({ a: Schema.string, b: Schema.number }).extend(
      Schema.record(Schema.symbol, Schema.boolean),
    );
    const x = { a: "a", b: 1 };
    const y = { ...x, [symbol]: true };
    assert.isFalse(schema.equals(x, y));
    assert.isFalse(schema.equals(y, x));
    const record = Schema.record(Schema.string, Schema.unknown);
    assert.isFalse(record.equals({}, { extra: undefined }));
    assert.isFalse(record.equals({ extra: undefined }, {}));
  });

  test("index keys matching Object.prototype names are compared", () => {
    const schema = Schema.record(Schema.string, Schema.number);
    for (const key of ["constructor", "toString", "valueOf"]) {
      assert.isFalse(schema.equals({ [key]: 1 }, { [key]: 2 }));
      assert.isFalse(schema.equals({ [key]: 2 }, { [key]: 1 }));
      assert.isTrue(schema.equals({ [key]: 1 }, { [key]: 1 }));
    }
  });

  test("rest tails use their own comparators and stable indices", () => {
    const schema = Schema.fromAST<readonly [...string[], { n: number }, boolean, string]>(
      AST.createTuple(
        Vector.empty(),
        Just(Vector(AST.stringKeyword, Schema.struct({ n: Schema.number }).ast, AST.booleanKeyword, AST.stringKeyword)),
        true,
      ),
    );
    const x: readonly [...string[], { n: number }, boolean, string] = ["a", "b", { n: 1 }, true, "end"];
    assert.isTrue(schema.equals(x, ["a", "b", { n: 1 }, true, "end"]));
    assert.isFalse(schema.equals(x, ["a", "b", { n: 2 }, true, "end"]));
    assert.isFalse(schema.equals(x, ["a", "b", { n: 1 }, false, "end"]));
    assert.isFalse(schema.equals(x, ["a", "b", { n: 1 }, true, "other"]));
    assert.isTrue(schema.equals([{ n: 1 }, true, "end"], [{ n: 1 }, true, "end"]));
  });

  test("omitted optional tuple elements are not passed to struct comparators", () => {
    const schema = Schema.fromAST<readonly [string, { n: number }?]>(
      AST.createTuple(
        Vector(
          AST.createElement(AST.stringKeyword, false),
          AST.createElement(Schema.struct({ n: Schema.number }).ast, true),
        ),
        Nothing(),
        true,
      ),
    );
    assert.isTrue(schema.equals(["a"], ["a"]));
    assert.isFalse(schema.equals(["a"], ["a", { n: 1 }]));
    assert.isTrue(schema.equals(["a", { n: 1 }], ["a", { n: 1 }]));
  });

  test("derived optional tuple elements compare explicit undefined safely", () => {
    const schema = Derive<Schema<[string, { n: number }?]>>();
    assert.isTrue(schema.decode(["a", undefined]).isRight());
    assert.isTrue(schema.decode(["a", { n: 1 }]).isRight());
    assert.isFalse(schema.equals(["a", undefined], ["a", { n: 1 }]));
    assert.isFalse(schema.equals(["a", { n: 1 }], ["a", undefined]));
    assert.isTrue(schema.equals(["a", undefined], ["a", undefined]));
    assert.isTrue(schema.equals(["a"], ["a"]));
    assert.isTrue(schema.equals(["a", { n: 1 }], ["a", { n: 1 }]));
  });

  test("declaration type parameters and struct properties reuse memoized equality", () => {
    let calls    = 0;
    const parse  = () => (input: unknown) => ParseResult.succeed(input);
    const shared = AST.createDeclaration(
      Vector.empty(),
      parse,
      parse,
      ASTAnnotationMap.empty.annotate(ASTAnnotation.EqHook, () => {
        calls++;
        return Eq.strict;
      }),
    );
    const outer = AST.createDeclaration(
      Vector(shared, shared),
      parse,
      parse,
      ASTAnnotationMap.empty.annotate(ASTAnnotation.EqHook, () => Eq.strict),
    );
    assert.isTrue(Schema.fromAST(outer).equals(1, 1));
    const schema = Schema.fromAST(
      AST.createTypeLiteral(
        Vector(
          AST.createPropertySignature("a", shared, false, true),
          AST.createPropertySignature("b", shared, false, true),
        ),
        Vector.empty(),
      ),
    );
    assert.isTrue(schema.equals({ a: 1, b: 2 }, { a: 1, b: 2 }));
    assert.strictEqual(calls, 1);
  });

  test("TypeLiteral", () => {
    const s1     = Symbol();
    const s2     = Symbol();
    const schema = Derive<Schema<{ a: string; b: number; [x: symbol]: boolean }>>();
    assert.isTrue(schema.equals({ a: "a", b: 1, [s1]: true, [s2]: false }, { a: "a", b: 1, [s1]: true, [s2]: false }));
    assert.isFalse(schema.equals({ a: "a", b: 1, [s1]: true, [s2]: false }, { a: "b", b: 2, [s1]: true, [s2]: false }));
    assert.isFalse(schema.equals({ a: "a", b: 1, [s1]: true, [s2]: false }, { a: "a", b: 2, [s1]: true, [s2]: false }));
    assert.isFalse(schema.equals({ a: "a", b: 1, [s1]: true, [s2]: false }, { a: "a", b: 1, [s1]: true, [s2]: true }));
  });
  test("Tuple", () => {
    const schema = Derive<Schema<[string, number, boolean, Array<number>, string]>>();
    assert.isTrue(schema.equals(["a", 1, true, [1, 2, 3], "b"], ["a", 1, true, [1, 2, 3], "b"]));
    assert.isFalse(schema.equals(["a", 1, true, [3, 2, 1], "b"], ["a", 1, true, [1, 2, 3], "b"]));
  });
});
