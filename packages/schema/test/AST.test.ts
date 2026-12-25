import {
  ASTTag,
  concrete,
  getCardinality,
  getFrom,
  getLiterals,
  getParameter,
  getTo,
  getWeight,
} from "@fncts/schema/AST";
import { getKeysForIndexSignature } from "@fncts/schema/utils";
import { assert } from "vitest";

function expectEqual(left: unknown, right: unknown) {
  assert.isTrue(Equatable.strictEquals(left, right));
  assert.isTrue(Equatable.deepEquals(left, right));
}

function expectNotEqual(left: unknown, right: unknown) {
  assert.isFalse(Equatable.strictEquals(left, right));
  assert.isFalse(Equatable.deepEquals(left, right));
}

suite("AST projections and validation", () => {
  test("declaration projections recurse into type parameters and preserve factories and annotations", () => {
    const decode = () => (input: unknown) => ParseResult.succeed(input);
    const encode = () => (input: unknown) => ParseResult.succeed(input);
    const annotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "declaration");
    const transform   = AST.createTransform(
      AST.stringKeyword,
      AST.numberKeyword,
      (s: string) => ParseResult.succeed(Number(s)),
      (n: number) => ParseResult.succeed(String(n)),
    );
    const nested      = AST.createDeclaration(Vector(transform), decode, encode, annotations);
    const declaration = AST.createDeclaration(Vector(transform, nested), decode, encode, annotations);

    for (const [project, expected] of [
      [getFrom, AST.stringKeyword],
      [getTo, AST.numberKeyword],
    ] as const) {
      const projected = project(declaration);
      assert.isTrue(projected.isDeclaration());
      if (projected.isDeclaration()) {
        expectEqual(
          projected.typeParameters,
          Vector(expected, AST.createDeclaration(Vector(expected), decode, encode, annotations)),
        );
        assert.strictEqual(projected.decode, decode);
        assert.strictEqual(projected.encode, encode);
        assert.strictEqual(projected.annotations, annotations);
      }
    }
    assert.strictEqual(declaration.typeParameters[0], transform);

    const surrogate = AST.createDeclaration(
      Vector(AST.booleanKeyword),
      decode,
      encode,
      annotations.annotate(ASTAnnotation.Surrogate, transform),
    );
    assert.strictEqual(getFrom(surrogate), AST.stringKeyword);
    assert.strictEqual(getTo(surrogate), AST.numberKeyword);
  });

  test("validation projections strip input brands and preserve output brands", () => {
    const validations = Vector(Validation((n: number) => n > 0, "Positive" as string));
    const annotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "positive");
    const transform   = AST.createTransform(
      AST.stringKeyword,
      AST.numberKeyword,
      (s: string) => ParseResult.succeed(Number(s)),
      (n: number) => ParseResult.succeed(String(n)),
    );
    const validation = AST.createValidation(transform, validations, annotations);
    assert.strictEqual(getFrom(validation), AST.stringKeyword);
    expectEqual(getTo(validation), AST.createValidation(AST.numberKeyword, validations, annotations));
  });

  test("validation forwards structural helpers to the underlying schema", () => {
    const base = AST.createTypeLiteral(
      Vector(
        AST.createPropertySignature("kind", AST.createLiteral("a"), false, true),
        AST.createPropertySignature("value", AST.numberKeyword, false, true),
      ),
      Vector.empty(),
    );
    const validation = AST.createValidation(base, Vector.empty());
    expectEqual(validation.getPropertySignatures, base.getPropertySignatures);
    expectEqual(validation.keysof, base.keysof);
    expectEqual(validation.partial, base.partial);
    expectEqual(validation.pick(Vector("kind")), base.pick(Vector("kind")));
    expectEqual(validation.omit(Vector("kind")), base.omit(Vector("kind")));
    assert.deepEqual(getLiterals(validation, true), getLiterals(base, true));
    assert.deepEqual(getLiterals(validation, false), getLiterals(base, false));
    assert.strictEqual(getCardinality(validation), getCardinality(base));
    assert.strictEqual(getCardinality(AST.createValidation(AST.stringKeyword, Vector.empty())), 3);
    const [x, y, z] = getWeight(base);
    assert.deepEqual(getWeight(validation), [x + 1, y, z]);
  });

  test("validated string and symbol record keys unwrap recursively", () => {
    const symbol = Symbol("key");
    const input  = { a: 1, [symbol]: 2 };
    for (const [parameter, keys] of [
      [AST.stringKeyword, Vector("a")],
      [AST.symbolKeyword, Vector(symbol)],
    ] as const) {
      const validation = AST.createValidation(
        AST.createRefinement(parameter, () => true),
        Vector.empty(),
      );
      const record = AST.createRecord(validation, AST.numberKeyword, true);
      assert.strictEqual(record.indexSignatures.length, 1);
      assert.strictEqual(record.indexSignatures[0]!.parameter, validation);
      assert.strictEqual(getParameter(validation), parameter);
      expectEqual(record.keysof, Vector(parameter));
      expectEqual(getKeysForIndexSignature(input, validation), keys);
    }
  });
});

suite("validated union record keys", () => {
  test("nested validations retain their annotations and predicates on each index branch", () => {
    const innerAnnotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "inner");
    const outerAnnotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "outer");
    const innerValidations = Vector(
      Validation((key: string | symbol) => typeof key === "symbol" || key.length > 0, "Named" as string),
    );
    const outerValidations = Vector(Validation((key: string | symbol) => key !== "blocked", "Allowed" as string));
    const inner            = AST.createValidation(
      AST.createUnion(Vector(AST.stringKeyword, AST.symbolKeyword)),
      innerValidations,
      innerAnnotations,
    );
    const key    = AST.createValidation(inner, outerValidations, outerAnnotations);
    const record = AST.createRecord(key, AST.numberKeyword, true);
    assert.strictEqual(record.indexSignatures.length, 2);
    for (const signature of record.indexSignatures) {
      const parameter = signature.parameter;
      assert.strictEqual(parameter._tag, ASTTag.Validation);
      if (parameter._tag === ASTTag.Validation) {
        assert.strictEqual(parameter.annotations, outerAnnotations);
        assert.strictEqual(parameter.validation, outerValidations);
        concrete(parameter.from);
        assert.strictEqual(parameter.from._tag, ASTTag.Validation);
        if (parameter.from._tag === ASTTag.Validation) {
          assert.strictEqual(parameter.from.annotations, innerAnnotations);
          assert.strictEqual(parameter.from.validation, innerValidations);
        }
      }
    }
    const schema = Schema.fromAST<Record<string | symbol, number>>(record);
    const symbol = Symbol("key");
    const input  = { a: 1, [symbol]: 2 };
    assert.deepEqual(schema.decode(input), ParseResult.succeed(input));
    assert.deepEqual(schema.encode(input), ParseResult.succeed(input));
    assert.isTrue(schema.decode({ "": 1 }).isLeft());
    assert.isTrue(schema.decode({ blocked: 1 }).isLeft());
  });

  test("refinement and validation wrappers split unions in either order", () => {
    const validationAnnotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "validation");
    const refinementAnnotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "refinement");
    const calls: Array<string>  = [];
    const validations           = Vector(
      Validation((key: string | symbol) => {
        calls.push("validation");
        return typeof key === "symbol" || key.length > 0;
      }, "Named" as string),
    );
    const predicate = (key: string | symbol) => {
      calls.push("refinement");
      return key !== "blocked";
    };
    const union     = AST.createUnion(Vector(AST.stringKeyword, AST.symbolKeyword));
    const refined   = AST.createRefinement(union, predicate, refinementAnnotations);
    const validated = AST.createValidation(union, validations, validationAnnotations);
    for (const key of [
      AST.createValidation(refined, validations, validationAnnotations),
      AST.createRefinement(validated, predicate, refinementAnnotations),
    ]) {
      calls.length = 0;
      const record = AST.createRecord(key, AST.numberKeyword, true);
      assert.deepEqual(calls, []);
      assert.strictEqual(record.indexSignatures.length, 2);
      for (const signature of record.indexSignatures) {
        const outer = signature.parameter;
        assert.strictEqual(outer._tag, key._tag);
        assert.strictEqual(outer.annotations, key.annotations);
        if (outer._tag === ASTTag.Validation) {
          assert.strictEqual(outer.validation, validations);
          concrete(outer.from);
          assert.strictEqual(outer.from._tag, ASTTag.Refinement);
          assert.strictEqual(outer.from.annotations, refinementAnnotations);
          if (outer.from._tag === ASTTag.Refinement) {
            assert.strictEqual(outer.from.predicate, predicate);
          }
        } else if (outer._tag === ASTTag.Refinement) {
          assert.strictEqual(outer.predicate, predicate);
          concrete(outer.from);
          assert.strictEqual(outer.from._tag, ASTTag.Validation);
          assert.strictEqual(outer.from.annotations, validationAnnotations);
          if (outer.from._tag === ASTTag.Validation) {
            assert.strictEqual(outer.from.validation, validations);
          }
        }
      }
      const schema = Schema.fromAST<Record<string | symbol, number>>(record);
      calls.length = 0;
      assert.deepEqual(schema.decode({ a: 1 }), ParseResult.succeed({ a: 1 }));
      assert.deepEqual(
        calls,
        key._tag === ASTTag.Validation ? ["refinement", "validation"] : ["validation", "refinement"],
      );
      const symbol = Symbol("key");
      const input  = { a: 1, [symbol]: 2 };
      assert.deepEqual(schema.decode(input), ParseResult.succeed(input));
      assert.deepEqual(schema.encode(input), ParseResult.succeed(input));
      assert.isTrue(schema.decode({ "": 1 }).isLeft());
      assert.isTrue(schema.decode({ blocked: 1 }).isLeft());
      assert.isTrue(schema.encode({ "": 1 }).isLeft());
      assert.isTrue(schema.encode({ blocked: 1 }).isLeft());
    }
  });

  test("non-union refinements retain their identity and annotations", () => {
    const annotations = ASTAnnotationMap.empty.annotate(ASTAnnotation.Title, "refined key");
    const key         = AST.createRefinement(AST.stringKeyword, (key: string) => key.length > 0, annotations);
    const record      = AST.createRecord(key, AST.numberKeyword, true);
    assert.strictEqual(record.indexSignatures[0]!.parameter, key);
    const schema = Schema.fromAST<Record<string, number>>(record);
    assert.deepEqual(schema.decode({ a: 1 }), ParseResult.succeed({ a: 1 }));
    assert.deepEqual(schema.encode({ a: 1 }), ParseResult.succeed({ a: 1 }));
    assert.isTrue(schema.decode({ "": 1 }).isLeft());
  });

  test("validated literal and unique-symbol keys fail explicitly at construction", () => {
    for (const literal of [AST.createLiteral("a"), AST.createUniqueSymbol(Symbol("key"))]) {
      const other      = literal.isUniqueSymbol() ? AST.stringKeyword : AST.symbolKeyword;
      const union      = AST.createUnion(Vector(literal, other));
      const validation = AST.createValidation(union, Vector.empty());
      for (const key of [
        validation,
        AST.createRefinement(validation, () => true),
        AST.createValidation(
          AST.createRefinement(union, () => true),
          Vector.empty(),
        ),
      ]) {
        assert.throws(() => AST.createRecord(key, AST.numberKeyword, true), "createRecord: Unsupported key");
      }
    }
  });
});

suite("AST structural equality", () => {
  test("equal primitive AST nodes", () => {
    expectEqual(AST.createLiteral("a"), AST.createLiteral("a"));

    const symbol = Symbol.for("ast-structural-equality");
    expectEqual(AST.createUniqueSymbol(symbol), AST.createUniqueSymbol(symbol));

    expectEqual(
      AST.createEnum(Vector(["a", 1] as const, ["b", 2] as const)),
      AST.createEnum(Vector(["a", 1] as const, ["b", 2] as const)),
    );
  });

  test("unequal nodes with different payloads", () => {
    expectNotEqual(AST.createLiteral("a"), AST.createLiteral("b"));
    expectNotEqual(AST.createEnum(Vector(["a", 1] as const)), AST.createEnum(Vector(["a", 2] as const)));
  });

  test("annotations compare structurally", () => {
    const annotations1 = ASTAnnotationMap.empty.annotate(
      ASTAnnotation.Surrogate,
      AST.createTuple(Vector(AST.createElement(AST.stringKeyword, false)), Just(Vector(AST.numberKeyword)), true),
    );
    const annotations2 = ASTAnnotationMap.empty.annotate(
      ASTAnnotation.Surrogate,
      AST.createTuple(Vector(AST.createElement(AST.stringKeyword, false)), Just(Vector(AST.numberKeyword)), true),
    );

    expectEqual(AST.createLiteral("annotated", annotations1), AST.createLiteral("annotated", annotations2));
  });

  test("equal nested tuple, type literal, and union structures", () => {
    const tuple1 = AST.createTuple(
      Vector(AST.createElement(AST.stringKeyword, false), AST.createElement(AST.numberKeyword, true)),
      Just(Vector(AST.booleanKeyword)),
      true,
    );
    const tuple2 = AST.createTuple(
      Vector(AST.createElement(AST.stringKeyword, false), AST.createElement(AST.numberKeyword, true)),
      Just(Vector(AST.booleanKeyword)),
      true,
    );

    const typeLiteral1 = AST.createTypeLiteral(
      Vector(
        AST.createPropertySignature("name", AST.stringKeyword, false, true),
        AST.createPropertySignature(Symbol.for("flag"), AST.booleanKeyword, true, false),
      ),
      Vector(AST.createIndexSignature(AST.stringKeyword, tuple1, true)),
    );
    const typeLiteral2 = AST.createTypeLiteral(
      Vector(
        AST.createPropertySignature("name", AST.stringKeyword, false, true),
        AST.createPropertySignature(Symbol.for("flag"), AST.booleanKeyword, true, false),
      ),
      Vector(AST.createIndexSignature(AST.stringKeyword, tuple2, true)),
    );

    expectEqual(AST.createUnion(Vector(tuple1, typeLiteral1)), AST.createUnion(Vector(tuple2, typeLiteral2)));
  });

  test("refinement and transform compare functions by reference", () => {
    const positive1 = (n: number): n is number => n > 0;
    const positive2 = (n: number): n is number => n > 0;
    const decode1   = (s: string) => ParseResult.succeed(s.length);
    const decode2   = (s: string) => ParseResult.succeed(s.length);
    const encode1   = (n: number) => ParseResult.succeed(String(n));
    const encode2   = (n: number) => ParseResult.succeed(String(n));

    expectNotEqual(
      AST.createRefinement(AST.numberKeyword, positive1),
      AST.createRefinement(AST.numberKeyword, positive2),
    );
    expectNotEqual(
      AST.createTransform(AST.stringKeyword, AST.numberKeyword, decode1, encode1),
      AST.createTransform(AST.stringKeyword, AST.numberKeyword, decode2, encode2),
    );
  });

  test("validation nodes compare branded validations structurally", () => {
    const predicate1 = (n: number) => n > 0;
    const predicate2 = (n: number) => n > 0;

    expectEqual(
      AST.createValidation(AST.numberKeyword, Vector(Validation(predicate1, "Positive" as string))),
      AST.createValidation(AST.numberKeyword, Vector(Validation(predicate1, "Positive" as string))),
    );
    expectNotEqual(
      AST.createValidation(AST.numberKeyword, Vector(Validation(predicate1, "Positive" as string))),
      AST.createValidation(AST.numberKeyword, Vector(Validation(predicate2, "Positive" as string))),
    );
  });

  test("lazy nodes compare by reference only", () => {
    const left  = AST.createLazy(() => AST.stringKeyword);
    const right = AST.createLazy(() => AST.stringKeyword);

    expectEqual(left, left);
    expectNotEqual(left, right);
  });
});
