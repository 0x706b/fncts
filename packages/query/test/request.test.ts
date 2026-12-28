import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";
import type {} from "@fncts/test/global";

import { Cache } from "@fncts/query/Cache";
import { SimpleRequest } from "@fncts/query/Request";
import { isTrue, strictEqualTo } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

class CollidingRequest extends SimpleRequest<Record<string, unknown>, never, number> {
  get [Symbol.hash](): number {
    return 0;
  }
}

class SiblingRequest extends SimpleRequest<Record<string, unknown>, never, number> {
  get [Symbol.hash](): number {
    return 0;
  }
}

class DerivedRequest extends CollidingRequest {}

suite("SimpleRequest", () => {
  test("compares ordered field names and strictly equivalent values, not hashes", () => {
    const shared = [1, 2];
    const pairs: readonly (readonly [CollidingRequest, CollidingRequest, boolean])[] = [
      [new CollidingRequest({ value: 1 }), new CollidingRequest({ value: 1 }), true],
      [new CollidingRequest({ constructor: 1 }), new CollidingRequest({ constructor: 1 }), true],
      [new CollidingRequest({ constructor: 1 }), new CollidingRequest({ constructor: 2 }), false],
      [new CollidingRequest({ value: 1 }), new CollidingRequest({ value: 2 }), false],
      [new CollidingRequest({ value: 1 }), new CollidingRequest({ different: 1 }), false],
      [new CollidingRequest({ a: 1, b: 2 }), new CollidingRequest({ b: 2, a: 1 }), false],
      [new CollidingRequest({ value: shared }), new CollidingRequest({ value: shared }), true],
      [new CollidingRequest({ value: [1, 2] }), new CollidingRequest({ value: [1, 2] }), false],
      [new CollidingRequest({ value: 1 }), new SiblingRequest({ value: 1 }), false],
      [new CollidingRequest({ value: 1 }), new DerivedRequest({ value: 1 }), false],
    ];
    return pairs
      .every(([left, right, equal]) => left[Symbol.equals](right) === equal && right[Symbol.equals](left) === equal)
      .assert(isTrue);
  });

  test("rejects unrelated values without hashing them", () => {
    const request   = new CollidingRequest({ value: 1 });
    const unrelated = {
      get [Symbol.hash](): number {
        throw new Error("unrelated value must not be hashed");
      },
    };
    return [null, undefined, 0, "request", {}, unrelated]
      .every((value) => !request[Symbol.equals](value))
      .assert(isTrue);
  });

  test.io(
    "isolates unequal collisions and reuses equivalent cache entries",
    IO.gen(function* (_) {
      const cache              = Cache.unsafeMake();
      const original           = new CollidingRequest({ value: 1 });
      const first              = yield* _(cache.lookup(original));
      const equivalent         = yield* _(cache.lookup(new CollidingRequest({ value: 1 })));
      const distinct           = yield* _(cache.lookup(new CollidingRequest({ value: 2 })));
      const renamed            = yield* _(cache.lookup(new CollidingRequest({ different: 1 })));
      const sibling            = yield* _(cache.lookup(new SiblingRequest({ value: 1 })));
      const derived            = yield* _(cache.lookup(new DerivedRequest({ value: 1 })));
      const reordered          = yield* _(cache.lookup(new CollidingRequest({ a: 1, b: 2 })));
      const reversed           = yield* _(cache.lookup(new CollidingRequest({ b: 2, a: 1 })));
      const constructorField   = yield* _(cache.lookup(new CollidingRequest({ constructor: 1 })));
      const constructorEqual   = yield* _(cache.lookup(new CollidingRequest({ constructor: 1 })));
      const constructorUnequal = yield* _(cache.lookup(new CollidingRequest({ constructor: 2 })));
      const reverseCache       = Cache.unsafeMake();
      const derivedFirst       = yield* _(reverseCache.lookup(new DerivedRequest({ value: 1 })));
      const baseSecond         = yield* _(reverseCache.lookup(new CollidingRequest({ value: 1 })));
      return (
        constructorField.isLeft().assert(isTrue) &&
        constructorEqual.isRight().assert(isTrue) &&
        (constructorField.value === constructorEqual.value).assert(isTrue) &&
        constructorUnequal.isLeft().assert(isTrue) &&
        (constructorField.value !== constructorUnequal.value).assert(isTrue) &&
        derivedFirst.isLeft().assert(isTrue) &&
        baseSecond.isLeft().assert(isTrue) &&
        (derivedFirst.value !== baseSecond.value).assert(isTrue) &&
        Hashable.unknown(original).assert(strictEqualTo(Hashable.unknown(new CollidingRequest({ value: 2 })))) &&
        first.isLeft().assert(isTrue) &&
        equivalent.isRight().assert(isTrue) &&
        (first.value === equivalent.value).assert(isTrue) &&
        [distinct, renamed, sibling, derived, reordered, reversed].every((entry) => entry.isLeft()).assert(isTrue) &&
        new Set([
          first.value,
          distinct.value,
          renamed.value,
          sibling.value,
          derived.value,
          reordered.value,
          reversed.value,
        ]).size.assert(strictEqualTo(7))
      );
    }),
  );
});
