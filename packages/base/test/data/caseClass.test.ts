import type {} from "@fncts/base/global";
import type {} from "@fncts/test/global";

import { isTrue } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

class Value extends CaseClass<Record<string, unknown>> {}
class Sibling extends CaseClass<Record<string, unknown>> {}
class Derived extends Value {}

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
});
