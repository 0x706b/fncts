import type {} from "@fncts/base/global";
import type {} from "@fncts/test/global";

import { CaseClassTypeId, isCaseClass, Tagged } from "@fncts/base/data/CaseClass";
import { isFalse, isTrue, strictEqualTo } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

class Value extends CaseClass<Record<string, unknown>> {}
class Empty extends CaseClass<{}> {}
class Sibling extends CaseClass<Record<string, unknown>> {}
class Derived extends Value {}
class TaggedEmpty extends Tagged("MyTag")<{}> {}
class TaggedValue extends Tagged("MyTag")<{ readonly a: number; readonly b: string }> {}
class CustomTaggedValue extends Tagged("Custom", "kind")<{ readonly a: number }> {}

suite("CaseClass", () => {
  test("uses the class prototype when a constructor field shadows the class", () => {
    const pairs: readonly (readonly [Value, unknown, boolean])[] = [
      [new Value({ constructor: 1 }), new Value({ constructor: 1 }), true],
      [new Value({ constructor: 1 }), new Value({ constructor: 2 }), false],
      [new Value({ constructor: null }), new Value({ constructor: null }), true],
      [new Value({ constructor: Object }), new Value({ constructor: Object }), true],
      [new Value({ constructor: Object }), new Sibling({ constructor: Object }), false],
      [new Value({ a: 1, b: 2 }), new Value({ b: 2, a: 1 }), false],
      [new Value({ a: 1 }), new Derived({ a: 1 }), true],
      [new Derived({ a: 1 }), new Value({ a: 1 }), false],
      [new Value({ constructor: 1 }), {}, false],
    ];
    return pairs.every(([left, right, expected]) => Equatable.strictEquals(left, right) === expected).assert(isTrue);
  });

  suite("isCaseClass", () => {
    test("accepts populated, empty, tagged, custom-key tagged, and subclass instances", () => {
      return (
        isCaseClass(new Value({ a: 1, b: 2 })).assert(isTrue) &&
        isCaseClass(new Empty()).assert(isTrue) &&
        isCaseClass(new Derived({ a: 1 })).assert(isTrue) &&
        isCaseClass(new TaggedEmpty({})).assert(isTrue) &&
        isCaseClass(new TaggedValue({ a: 1, b: "x" })).assert(isTrue) &&
        isCaseClass(new CustomTaggedValue({ a: 1 })).assert(isTrue)
      );
    });

    test("rejects constructors, spread copies, own keys, invalid inherited key lists, and primitives", () => {
      const value    = new Value({ a: 1 });
      const shadowed = new Value({ a: 1 });
      Object.defineProperty(shadowed, CaseClassTypeId, {
        value: ["a"],
        configurable: true,
      });

      const inheritedSymbol   = Object.create({ [CaseClassTypeId]: CaseClassTypeId });
      const inheritedString   = Object.create({ [CaseClassTypeId]: "a" });
      const inheritedBadArray = Object.create({ [CaseClassTypeId]: ["a", 1] });

      return (
        isCaseClass(CaseClass).assert(isFalse) &&
        isCaseClass(Value).assert(isFalse) &&
        isCaseClass(Derived).assert(isFalse) &&
        isCaseClass(TaggedValue).assert(isFalse) &&
        isCaseClass({ ...value }).assert(isFalse) &&
        isCaseClass({}).assert(isFalse) &&
        isCaseClass({ [CaseClassTypeId]: ["a"] }).assert(isFalse) &&
        isCaseClass(shadowed).assert(isFalse) &&
        isCaseClass(inheritedSymbol).assert(isFalse) &&
        isCaseClass(inheritedString).assert(isFalse) &&
        isCaseClass(inheritedBadArray).assert(isFalse) &&
        isCaseClass(Object.create({ [CaseClassTypeId]: new Array(1) })).assert(isFalse) &&
        isCaseClass(null).assert(isFalse) &&
        isCaseClass(undefined).assert(isFalse) &&
        isCaseClass(0).assert(isFalse) &&
        isCaseClass("case").assert(isFalse) &&
        isCaseClass(true).assert(isFalse) &&
        isCaseClass(Symbol()).assert(isFalse)
      );
    });

    test("narrows unknown to CaseArgs and removes static marker from CaseConstructor", () => {
      const input: unknown = new Value({ a: 1 });
      let keysLen          = -1;
      if (isCaseClass(input)) {
        const keys: ReadonlyArray<string> = input[CaseClassTypeId];
        keysLen = keys.length;
        // @ts-expect-error CaseArgs is an instance contract, not constructible
        () => new input({});
      }
      // @ts-expect-error CaseConstructor no longer promises a static key list
      void CaseClass[CaseClassTypeId];
      return keysLen.assert(strictEqualTo(1));
    });

    test("preserves construction and copy behavior", () => {
      const v = new Value({ a: 1, b: 2 });
      const t = new TaggedValue({ a: 1, b: "hello" });
      const e = new Empty();
      return (
        v.copy({ a: 3 }).assert(strictEqualTo(new Value({ a: 3, b: 2 }))) &&
        t.copy({ b: "world" }).assert(strictEqualTo(new TaggedValue({ a: 1, b: "world" }))) &&
        e.copy({}).assert(strictEqualTo(new Empty()))
      );
    });
  });
});
