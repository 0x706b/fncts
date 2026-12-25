import type { Transform, TypeLiteral } from "@fncts/schema/AST";

import { KeyError, MissingError, TransformationError, TypeError, TypeLiteralError } from "@fncts/schema/ParseError";
import { deepEqualTo, isJust, isLeft, isNothing, isRight, strictEqualTo } from "@fncts/test/control/Assertion";

import { expectFailure, expectSuccess } from "../utils.js";

suite("Schema parseOptional", () => {
  test("encoding a missing parseOptional field returns a missing-key ParseError", () => {
    const schema = Schema.struct({ x: Schema.number.parseOptional });
    const ast    = schema.ast as Transform;
    return schema
      .encode({})
      .assert(
        isLeft(
          deepEqualTo(
            TransformationError(
              ast,
              {},
              "Type",
              TypeLiteralError(
                ast.to as TypeLiteral,
                {},
                Vector(KeyError(AST.createLiteral("x"), "x", new MissingError())),
              ),
            ),
          ),
        ),
      );
  });

  test("lazy parseOptional fields decode and encode without a special AST wrapper", () => {
    const schema = Schema.struct({ x: Schema.lazy(() => Schema.number).parseOptional });
    return (
      schema.decode({}).assert(isRight(deepEqualTo({ x: Nothing() }))) &&
      schema.decode({ x: null }).assert(isRight(deepEqualTo({ x: Nothing() }))) &&
      schema.decode({ x: 1 }).assert(isRight(deepEqualTo({ x: Just(1) }))) &&
      schema.encode({ x: Nothing() }).assert(isRight(deepEqualTo({}))) &&
      schema.encode({ x: Just(1) }).assert(isRight(deepEqualTo({ x: 1 })))
    );
  });

  test("symbol parseOptional fields preserve ordinary optional fields", () => {
    const key    = Symbol("maybe");
    const schema = Schema.struct({
      name: Schema.string,
      extra: Schema.number.optional,
      [key]: Schema.number.parseOptional,
    });
    return (
      schema.decode({ name: "a" }).assert(isRight(deepEqualTo({ name: "a", [key]: Nothing() }))) &&
      schema
        .decode({ name: "a", extra: 2, [key]: 1 })
        .assert(isRight(deepEqualTo({ name: "a", extra: 2, [key]: Just(1) }))) &&
      schema.encode({ name: "a", [key]: Nothing() }).assert(isRight(deepEqualTo({ name: "a" }))) &&
      schema
        .encode({ name: "a", extra: 2, [key]: Just(1) })
        .assert(isRight(deepEqualTo({ name: "a", extra: 2, [key]: 1 })))
    );
  });

  test("parseOptional field in struct - present", () => {
    const schema = Schema.struct({
      name: Schema.string,
      maybeValue: Schema.number.parseOptional,
    });

    const result = schema.decode({ name: "test", maybeValue: 42 }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    return result.name.assert(strictEqualTo("test")) && result.maybeValue.assert(isJust(strictEqualTo(42)));
  });

  test("parseOptional field in struct - missing", () => {
    const schema = Schema.struct({
      name: Schema.string,
      maybeValue: Schema.number.parseOptional,
    });

    const result = schema.decode({ name: "test" }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    return result.name.assert(strictEqualTo("test")) && result.maybeValue.assert(isNothing);
  });

  test("parseOptional field in struct - null becomes Nothing", () => {
    const schema = Schema.struct({
      name: Schema.string,
      maybeValue: Schema.number.parseOptional,
    });

    const result = schema.decode({ name: "test", maybeValue: null }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    return result.name.assert(strictEqualTo("test")) && result.maybeValue.assert(isNothing);
  });

  test("parseOptional field in struct - undefined becomes Nothing", () => {
    const schema = Schema.struct({
      name: Schema.string,
      maybeValue: Schema.number.parseOptional,
    });

    const result = schema.decode({ name: "test", maybeValue: undefined }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    return result.name.assert(strictEqualTo("test")) && result.maybeValue.assert(isNothing);
  });

  test("parseOptional field in struct - wrong type", () => {
    const schema = Schema.struct({
      name: Schema.string,
      maybeValue: Schema.number.parseOptional,
    });

    const result = schema.decode({ name: "test", maybeValue: "not a number" }).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(8));
  });

  test("multiple parseOptional fields", () => {
    const schema = Schema.struct({
      a: Schema.string,
      b: Schema.number.parseOptional,
      c: Schema.boolean.parseOptional,
    });

    const result1 = schema.decode({ a: "x" }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    const check1 = result1.a.assert(strictEqualTo("x")) && result1.b.assert(isNothing) && result1.c.assert(isNothing);

    const result2 = schema.decode({ a: "x", b: 42 }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    const check2 =
      result2.a.assert(strictEqualTo("x")) &&
      result2.b.assert(isJust(strictEqualTo(42))) &&
      result2.c.assert(isNothing);

    const result3 = schema.decode({ a: "x", b: 42, c: true }).match(
      (e) => {
        throw e;
      },
      (a) => a,
    );

    const check3 =
      result3.a.assert(strictEqualTo("x")) &&
      result3.b.assert(isJust(strictEqualTo(42))) &&
      result3.c.assert(isJust(strictEqualTo(true)));

    return check1 && check2 && check3;
  });
});
