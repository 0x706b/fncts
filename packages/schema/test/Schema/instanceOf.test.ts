import type { Refinement } from "@fncts/schema/AST";

import { RefinementError, TypeError } from "@fncts/schema/ParseError";

import { expectDecodeSuccess } from "../utils.js";

suite("Schema instanceOf", () => {
  test("decodes a Date instance with instanceOf", () => {
    const schema = Schema.object.instanceOf(Date);

    const date = new Date();
    return expectDecodeSuccess(schema, date, date);
  });

  test("fails decode when instanceOf receives a string", () => {
    const schema = Schema.object.instanceOf(Date);

    const result = schema.decode("not a date").match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(7));
  });

  test("fails decode when instanceOf receives a plain object", () => {
    const schema = Schema.object.instanceOf(Date);

    const result = schema.decode({}).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(7));
  });

  test("fails decode when instanceOf receives null", () => {
    const schema = Schema.object.instanceOf(Date);

    const result = schema.decode(null).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(7));
  });

  test("with custom class", () => {
    class Person {
      constructor(readonly name: string) {}
    }

    const schema = Schema.object.instanceOf(Person);

    const personCheck = expectDecodeSuccess(schema, new Person("Alice"), new Person("Alice"));

    const result = schema.decode({ name: "Alice" }).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return personCheck && result._tag.assert(strictEqualTo(7));
  });
});
