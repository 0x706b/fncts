import type {} from "@fncts/base/global";

import { IterableWeakSet } from "@fncts/base/collection/weak/IterableWeakSet";
import { deepEqualTo } from "@fncts/test/control/Assertion";

suite("IterableWeakSet", () => {
  test("supports add, has, delete, size, and iteration", () => {
    const a     = { id: 1 };
    const b     = { id: 2 };
    const set   = new IterableWeakSet<{ id: number }>();
    const empty = set.size.assert(strictEqualTo(0)) && set.has(a).assert(isFalse);

    set.add(a);
    set.add(b);
    const added =
      set.size.assert(strictEqualTo(2)) &&
      set.has(a).assert(isTrue) &&
      set.has(b).assert(isTrue) &&
      Array.from(set).assert(deepEqualTo([a, b])) &&
      Array.from(set.keys()).assert(deepEqualTo([a, b])) &&
      Array.from(set.values()).assert(deepEqualTo([a, b])) &&
      Array.from(set.entries()).assert(
        deepEqualTo([
          [a, a],
          [b, b],
        ]),
      );
    const deleted = set.delete(a).assert(isTrue) && set.delete(a).assert(isFalse);

    return (
      empty &&
      added &&
      deleted &&
      set.size.assert(strictEqualTo(1)) &&
      set.has(a).assert(isFalse) &&
      Array.from(set).assert(deepEqualTo([b]))
    );
  });

  test("clears entries and keeps multiple instances independent while sharing static registry", () => {
    const a     = { id: 1 };
    const b     = { id: 2 };
    const set1  = new IterableWeakSet<{ id: number }>([a]);
    const set2  = new IterableWeakSet<{ id: number }>([b]);
    const added =
      set1.has(a).assert(isTrue) &&
      set1.has(b).assert(isFalse) &&
      set2.has(b).assert(isTrue) &&
      set2.has(a).assert(isFalse);

    set1.clear();
    const cleared =
      set1.size.assert(strictEqualTo(0)) &&
      set1.has(a).assert(isFalse) &&
      set2.size.assert(strictEqualTo(1)) &&
      set2.has(b).assert(isTrue);

    const visited: Array<number> = [];
    set2.forEach((v) => visited.push(v.id));
    return added && cleared && visited.assert(deepEqualTo([2]));
  });

  test("ignores duplicate add calls so size stays 1 and clear does not throw", () => {
    const a   = { id: 1 };
    const set = new IterableWeakSet<{ id: number }>();

    set.add(a);
    set.add(a);
    const added = set.size.assert(strictEqualTo(1)) && Array.from(set).assert(deepEqualTo([a]));

    set.clear();
    return added && set.size.assert(strictEqualTo(0)) && set.has(a).assert(isFalse);
  });
});
