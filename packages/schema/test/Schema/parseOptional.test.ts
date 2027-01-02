import type { Transform, TypeLiteral } from "@fncts/schema/AST";

import { KeyError, MissingError, TransformationError, TypeError, TypeLiteralError } from "@fncts/schema/ParseError";
import { isJust, isNothing, strictEqualTo } from "@fncts/test/control/Assertion";

import { expectDecodeSuccess, expectEncodeFailure, expectEncodeSuccess } from "../utils.js";

suite("Schema parseOptional", () => {
  test("encoding a missing parseOptional field returns a missing-key ParseError", () => {
    const schema = Schema.struct({ x: Schema.number.parseOptional });
    const ast    = schema.ast as Transform;
    return expectEncodeFailure(
      schema,
      {},
      TransformationError(
        ast,
        {},
        "Type",
        TypeLiteralError(ast.to as TypeLiteral, {}, Vector(KeyError(AST.createLiteral("x"), "x", new MissingError()))),
      ),
    );
  });

  test("lazy parseOptional fields decode and encode without a special AST wrapper", () => {
    const schema = Schema.struct({ x: Schema.lazy(() => Schema.number).parseOptional });
    return (
      expectDecodeSuccess(schema, {}, { x: Nothing() }) &&
      expectDecodeSuccess(schema, { x: null }, { x: Nothing() }) &&
      expectDecodeSuccess(schema, { x: 1 }, { x: Just(1) }) &&
      expectEncodeSuccess(schema, { x: Nothing() }, {}) &&
      expectEncodeSuccess(schema, { x: Just(1) }, { x: 1 })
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
      expectDecodeSuccess(schema, { name: "a" }, { name: "a", [key]: Nothing() }) &&
      expectDecodeSuccess(schema, { name: "a", extra: 2, [key]: 1 }, { name: "a", extra: 2, [key]: Just(1) }) &&
      expectEncodeSuccess(schema, { name: "a", [key]: Nothing() }, { name: "a" }) &&
      expectEncodeSuccess(schema, { name: "a", extra: 2, [key]: Just(1) }, { name: "a", extra: 2, [key]: 1 })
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
