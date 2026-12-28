import type {} from "@fncts/base/global";
import type {} from "@fncts/test/global";

import { DataClass } from "@fncts/base/data/Data";
import { isTrue, strictEqualTo } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

suite("Hashable", () => {
  suite("numbers", () => {
    test("mixes fractions and large numbers", () =>
      (Hashable.number(0.25) !== Hashable.number(0.75)).assert(isTrue) &&
      (Hashable.number(2 ** 32) !== Hashable.number(2 ** 32 + 1)).assert(isTrue) &&
      (Hashable.number(-0.25) !== Hashable.number(-0.75)).assert(isTrue));

    test("returns stable finite integers including non-finite inputs", () =>
      [0, -0, 1, -1, 0.25, -0.25, NaN, Infinity, -Infinity, Number.MAX_VALUE]
        .every((value) => {
          const hash = Hashable.number(value);
          return (
            Number.isFinite(hash) &&
            Number.isInteger(hash) &&
            hash === Hashable.number(value) &&
            hash === Hashable.unknown(value)
          );
        })
        .assert(isTrue) && Hashable.number(0).assert(strictEqualTo(Hashable.number(-0))));

    test("preserves integer coercion and mixes around the large-number boundary", () => {
      const boundary = 0xffffffff;
      return (
        [-1, 0, 1, 42, 0x7fffffff]
          .every((value) => Hashable.number(value) === Hashable.optimize(value | 0))
          .assert(isTrue) &&
        [boundary - 1, boundary, boundary + 1]
          .every((value) => {
            let expected = value | 0;
            if (expected !== value) {
              expected ^= value * boundary;
            }
            if (value > boundary) {
              expected ^= value / boundary;
            }
            return Hashable.number(value) === Hashable.optimize(expected);
          })
          .assert(isTrue)
      );
    });
  });

  suite("completed traversals", () => {
    test("agrees across entry points in either call order and preserves existing keys", () => {
      const forward  = { a: 1, child: { b: 2 } };
      const backward = { a: 1, child: { b: 2 } };
      const first    = Hashable.plainObject(forward);
      const map      = HashMap.empty<object, number>().set(forward, 1);
      const second   = Hashable.unknown(backward);
      return (
        [
          Hashable.object(forward),
          Hashable.unknown(forward),
          Hashable.plainObject(forward),
          Hashable.object(backward),
          Hashable.plainObject(backward),
          second,
        ]
          .every((hash) => hash === first)
          .assert(isTrue) && map.get(forward).isJust().assert(isTrue)
      );
    });

    test("does not reuse an unrelated identity hash as a structural hash", () => {
      const value = { a: 1 };
      Hashable.miscRef(value);
      return Hashable.unknown(value).assert(strictEqualTo(Hashable.unknown({ a: 1 })));
    });

    test("allows a Data custom hash to delegate to plainObject", () => {
      class Value extends DataClass<{ a: number }> {}
      const value    = new Value({ a: 1 });
      const expected = Hashable.plainObject({ a: 1 });
      return (
        Hashable.plainObject(value).assert(strictEqualTo(expected)) &&
        Hashable.unknown(value).assert(strictEqualTo(expected)) &&
        Hashable.object(value).assert(strictEqualTo(expected))
      );
    });

    test("reads a getter once even when its shared child has hash zero", () => {
      let reads   = 0;
      const child = {
        get [Symbol.hash]() {
          return 0;
        },
      };
      Hashable.unknown(child);
      const value = {
        get a() {
          reads++;
          return child;
        },
        b: child,
      };
      const hash = Hashable.unknown(value);
      return reads.assert(strictEqualTo(1)) && Hashable.unknown(value).assert(strictEqualTo(hash));
    });

    test("reuses enumerable values read during dispatch", () => {
      const values = [
        1,
        function (this: object) {
          return this;
        },
      ];
      return (
        values
          .every((valueOf) => {
            let reads   = 0;
            const value = {
              get valueOf() {
                reads++;
                return valueOf;
              },
              a: 1,
            };
            Hashable.unknown(value);
            return reads === 1;
          })
          .assert(isTrue) &&
        (() => {
          let reads   = 0;
          const value = {
            get constructor() {
              reads++;
              return Object;
            },
            a: 1,
          };
          Hashable.unknown(value);
          return reads === 1;
        })().assert(isTrue)
      );
    });

    test("retries after the original getter or nested hash error", () => {
      const error = new Error("retry");
      return [false, true]
        .every((nested) => {
          let fail    = true;
          const child = {
            get [Symbol.hash]() {
              if (fail) {
                throw error;
              }
              return 7;
            },
          };
          const value = {
            get a() {
              if (!nested && fail) {
                throw error;
              }
              return nested ? child : 7;
            },
          };
          let caught: unknown;
          try {
            Hashable.unknown(value);
          } catch (cause) {
            caught = cause;
          }
          fail = false;
          return caught === error && Hashable.unknown(value) === Hashable.unknown({ a: nested ? child : 7 });
        })
        .assert(isTrue);
    });

    test("shared siblings are not cycles", () => {
      const child = { a: 1 };
      return Hashable.unknown({ a: child, b: child }).assert(
        strictEqualTo(Hashable.unknown({ a: { a: 1 }, b: { a: 1 } })),
      );
    });

    test("terminates built-in cycles independently of the first root", () => {
      const selfArray: unknown[] = [];
      selfArray.push(selfArray);
      const selfRecord: Record<string, unknown> = {};
      selfRecord.self = selfRecord;
      const graph     = () => {
        const record: Record<string, unknown> = { label: 1 };
        const array  = [record];
        record.array = array;
        return { record, array };
      };
      const a          = graph();
      const b          = graph();
      const recordHash = Hashable.unknown(a.record);
      const arrayHash  = Hashable.unknown(b.array);
      return (
        Hashable.unknown(selfArray).assert(strictEqualTo(Hashable.array(selfArray))) &&
        Hashable.unknown(selfRecord).assert(strictEqualTo(Hashable.plainObject(selfRecord))) &&
        Hashable.unknown(b.record).assert(strictEqualTo(recordHash)) &&
        Hashable.unknown(a.array).assert(strictEqualTo(arrayHash)) &&
        Hashable.unknown(a.record).assert(strictEqualTo(recordHash))
      );
    });
  });

  suite("unordered containers", () => {
    test("ignores record, map, and set insertion order including nested values", () => {
      const pairs: readonly (readonly [unknown, unknown])[] = [
        [
          { a: 1, b: 2 },
          { b: 2, a: 1 },
        ],
        [{ a: 1 }, Object.assign(Object.create(null), { a: 1 })],
        [{}, Object.create(null)],
        [new Map(), new Map()],
        [new Set(), new Set()],
        [
          new Map<unknown, unknown>([
            [{ a: 1, b: 2 }, [3]],
            [4, { x: 5, y: 6 }],
          ]),
          new Map<unknown, unknown>([
            [4, { y: 6, x: 5 }],
            [{ b: 2, a: 1 }, [3]],
          ]),
        ],
        [new Set<unknown>([{ a: 1, b: 2 }, [3]]), new Set<unknown>([[3], { b: 2, a: 1 }])],
      ];
      return pairs
        .every(
          ([left, right]) => Equatable.deepEquals(left, right) && Hashable.unknown(left) === Hashable.unknown(right),
        )
        .assert(isTrue);
    });

    test("keeps each map key paired with its own value", () =>
      (
        Hashable.unknown(
          new Map([
            [1, 2],
            [3, 4],
          ]),
        ) !==
        Hashable.unknown(
          new Map([
            [1, 4],
            [3, 2],
          ]),
        )
      ).assert(isTrue));

    test("keeps arrays and explicit iterators ordered", () =>
      (Hashable.unknown([1, 2]) !== Hashable.unknown([2, 1])).assert(isTrue) &&
      (Hashable.iterator([1, 2][Symbol.iterator]()) !== Hashable.iterator([2, 1][Symbol.iterator]())).assert(isTrue));

    test("terminates self-containing maps and sets and mixed-container cycles", () => {
      const map = new Map<unknown, unknown>();
      map.set(map, map);
      const set = new Set<unknown>();
      set.add(set);
      const graph = () => {
        const record: Record<string, unknown> = {};
        const map    = new Map<unknown, unknown>();
        const set    = new Set<unknown>();
        record.array = [map];
        map.set(record, set);
        set.add(record);
        return { record, map, set };
      };
      const a          = graph();
      const b          = graph();
      const recordHash = Hashable.unknown(a.record);
      const mapHash    = Hashable.unknown(b.map);
      return (
        Hashable.unknown(map).assert(strictEqualTo(Hashable.unknown(map))) &&
        Hashable.unknown(set).assert(strictEqualTo(Hashable.unknown(set))) &&
        Hashable.unknown(b.record).assert(strictEqualTo(recordHash)) &&
        Hashable.unknown(a.map).assert(strictEqualTo(mapHash)) &&
        Hashable.unknown(a.set).assert(strictEqualTo(Hashable.unknown(b.set)))
      );
    });
  });

  suite("iterators", () => {
    test("does not consume a generator during generic hashing or map lookup", () => {
      function* values() {
        yield 1;
        yield 2;
      }
      const iterator = values();
      const hash     = Hashable.unknown(iterator);
      const map      = HashMap.empty<object, number>().set(iterator, 1);
      return (
        Hashable.unknown(iterator).assert(strictEqualTo(hash)) &&
        map.get(iterator).isJust().assert(isTrue) &&
        iterator.next().value.assert(strictEqualTo(1))
      );
    });

    test("does not call unsupported iterator factories or next", () => {
      const throwingFactory = {
        [Symbol.iterator](): Iterator<unknown> {
          throw new Error("factory");
        },
      };
      const throwingNext = {
        [Symbol.iterator]() {
          return this;
        },
        next(): IteratorResult<unknown> {
          throw new Error("next");
        },
      };
      return [throwingFactory, throwingNext]
        .every((value) => {
          const hash = Hashable.unknown(value);
          return Hashable.unknown(value) === hash;
        })
        .assert(isTrue);
    });

    test("explicitly consumes the remaining iterator values in order", () => {
      const iterator = [0, 1, 2][Symbol.iterator]();
      iterator.next();
      const hash = Hashable.iterator(iterator);
      return (
        hash.assert(strictEqualTo(Hashable.iterator([1, 2][Symbol.iterator]()))) &&
        (iterator.next().done === true).assert(isTrue)
      );
    });

    test("keeps custom hashes ahead of iterable handling", () => {
      const iterable = {
        get [Symbol.hash]() {
          return 123;
        },
        [Symbol.iterator](): Iterator<unknown> {
          throw new Error("custom hash must win");
        },
      };
      return Hashable.unknown(iterable).assert(strictEqualTo(Hashable.optimize(123)));
    });
  });

  suite("symbols", () => {
    test("shares direct and generic hashes for local, registered, and well-known symbols", () => {
      const symbols = [Symbol(), Symbol("same"), Symbol("same"), Symbol.for(""), Symbol.for("named"), Symbol.iterator];
      return (
        symbols
          .every((symbol) => {
            const hash = Hashable.symbol(symbol);
            return hash === Hashable.symbol(symbol) && hash === Hashable.unknown(symbol);
          })
          .assert(isTrue) &&
        Hashable.symbol(Symbol.for("")).assert(strictEqualTo(Hashable.string(""))) &&
        Hashable.symbol(Symbol.for("named")).assert(strictEqualTo(Hashable.string("named")))
      );
    });

    test("keeps local symbols as distinct immutable map keys", () => {
      const first  = Symbol("same");
      const second = Symbol("same");
      const map    = HashMap.empty<symbol, number>().set(first, 1).set(second, 2);
      return (
        map.size.assert(strictEqualTo(2)) &&
        map
          .get(first)
          .match(
            () => false,
            (value) => value === 1,
          )
          .assert(isTrue) &&
        map
          .get(second)
          .match(
            () => false,
            (value) => value === 2,
          )
          .assert(isTrue)
      );
    });

    test("spreads anonymous and same-description symbol batches and retrieves each key", () =>
      [() => Symbol(), () => Symbol("same")]
        .every((make) => {
          const keys   = Array.from({ length: 256 }, make);
          const hashes = new Set(keys.map((key) => Hashable.symbol(key)));
          let map      = HashMap.empty<symbol, number>();
          for (let i = 0; i < keys.length; i++) {
            map = map.set(keys[i]!, i);
          }
          return (
            hashes.size > 1 &&
            map.size === keys.length &&
            keys.every((key, index) =>
              map.get(key).match(
                () => false,
                (value) => value === index,
              ),
            )
          );
        })
        .assert(isTrue));
  });

  suite("arrays", () => {
    test("includes every element in order and preserves the empty seed", () =>
      Hashable.array([]).assert(strictEqualTo(Hashable.optimize(6151))) &&
      Hashable.array([1]).assert(strictEqualTo(Hashable.combine(6151, Hashable.number(1)))) &&
      new Set(
        [
          [1, 3],
          [2, 3],
          [3, 1],
        ].map((value) => Hashable.array(value)),
      ).size.assert(strictEqualTo(3)) &&
      (Hashable.array([1, 2]) !== Hashable.array([1, 3])).assert(isTrue));

    test("direct and generic paths agree, including holes", () => {
      const sparse = new Array(2);
      sparse[1]    = 1;
      return (
        [[], [1], [1, 3], sparse].every((value) => Hashable.array(value) === Hashable.unknown(value)).assert(isTrue) &&
        Hashable.array(sparse).assert(strictEqualTo(Hashable.array([undefined, 1])))
      );
    });
  });
});
