import type {} from "@fncts/base/global";
import type {} from "@fncts/test/global";

import { hasInheritedTypeId, hasProperty } from "@fncts/base/util/predicates";
import { isFalse, isTrue } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

const TestTypeId  = Symbol.for("fncts.test.HasInheritedTypeId");
const WrongTypeId = Symbol.for("fncts.test.HasInheritedTypeId.Wrong");

class WithGetter {
  get [TestTypeId]() {
    return TestTypeId;
  }
}

class WithGetterSubclass extends WithGetter {}

suite("predicates", () => {
  suite("hasInheritedTypeId", () => {
    test("accepts inherited getter and prototype values", () => {
      const protoValue = Object.create({ [TestTypeId]: TestTypeId });
      return (
        hasInheritedTypeId(new WithGetter(), TestTypeId).assert(isTrue) &&
        hasInheritedTypeId(new WithGetterSubclass(), TestTypeId).assert(isTrue) &&
        hasInheritedTypeId(protoValue, TestTypeId).assert(isTrue)
      );
    });

    test("rejects own, shadowing, wrong inherited markers, unrelated objects, null, and primitives", () => {
      const instance = new WithGetter();
      const shadowed = new WithGetter();
      Object.defineProperty(shadowed, TestTypeId, {
        value: TestTypeId,
        configurable: true,
      });

      const wrongInheritedSymbol = Object.create({ [TestTypeId]: WrongTypeId });
      const wrongInheritedString = Object.create({ [TestTypeId]: "wrong" });

      return (
        hasInheritedTypeId({ ...instance }, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId({ [TestTypeId]: TestTypeId }, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(shadowed, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(wrongInheritedSymbol, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(wrongInheritedString, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId({}, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(null, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(undefined, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(0, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId("str", TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(true, TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(Symbol(), TestTypeId).assert(isFalse) &&
        hasInheritedTypeId(() => {}, TestTypeId).assert(isFalse)
      );
    });

    test("leaves hasProperty behavior unchanged", () => {
      return (
        hasProperty({ [TestTypeId]: TestTypeId }, TestTypeId).assert(isTrue) &&
        hasProperty(new WithGetter(), TestTypeId).assert(isTrue) &&
        hasProperty({}, TestTypeId).assert(isFalse) &&
        hasProperty(null, TestTypeId).assert(isFalse)
      );
    });
  });
});
