import * as HashMapMod from "@fncts/base/collection/immutable/HashMap";
import {
  fromFoldable as hashMapFromFoldable,
  HashMap,
  HashMapTypeId,
  isHashMap,
} from "@fncts/base/collection/immutable/HashMap";
import * as ReadonlyArray from "@fncts/base/collection/immutable/ReadonlyArray";
import { HashEq } from "@fncts/base/data/HashEq";
import { isJust, isNothing } from "@fncts/test/control/Assertion";

class Key implements Equatable, Hashable {
  constructor(readonly n: number) {}

  get [Symbol.hash](): number {
    return Hashable.unknown(this.n);
  }

  [Symbol.equals](u: unknown): boolean {
    return u instanceof Key && this.n === u.n;
  }
}

class Value implements Equatable {
  constructor(readonly s: string) {}

  get [Symbol.hash](): number {
    return Hashable.unknown(this.s);
  }

  [Symbol.equals](u: unknown): boolean {
    return u instanceof Value && this.s === u.s;
  }
}

suite("HashMap", () => {
  function key(n: number): Key {
    return new Key(n);
  }

  function value(s: string): Value {
    return new Value(s);
  }

  function numberEntries<A>(map: HashMap<number, A>): Array<[number, A]> {
    return Array.from(map, ([k, v]) => [k, v] as [number, A]).sort(([a], [b]) => a - b);
  }

  suite("structural deep keys", () => {
    const pairs: readonly (readonly [unknown, unknown])[] = [
      [
        { a: 1, b: [2, { x: 3, y: 4 }] },
        { b: [2, { y: 4, x: 3 }], a: 1 },
      ],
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
      [{ a: 1 }, Object.assign(Object.create(null), { a: 1 })],
    ];

    test("retrieves, replaces, and removes reordered equivalent keys in either direction", () =>
      pairs
        .every(([left, right]) =>
          [false, true].every((reverse) => {
            const original    = reverse ? right : left;
            const equivalent  = reverse ? left : right;
            const map         = HashMap.makeWith<unknown, string>(HashEq.StructuralDeep).set(original, "first");
            const replacement = map.set(equivalent, "second");
            return (
              Equatable.deepEquals(original, equivalent) &&
              Hashable.unknown(original) === Hashable.unknown(equivalent) &&
              map.get(equivalent).match(
                () => false,
                (value) => value === "first",
              ) &&
              replacement.size === 1 &&
              replacement.get(original).match(
                () => false,
                (value) => value === "second",
              ) &&
              replacement.remove(equivalent).isEmpty
            );
          }),
        )
        .assert(isTrue));
  });

  test("isEmpty", () => {
    return HashMap.empty<number, string>().isEmpty.assert(isTrue) && HashMap([0, "a"]).isEmpty.assert(isFalse);
  });

  test("makeWith", () => {
    const map = HashMap.makeWith<string, number>({
      hash: () => 0,
      equals: (x, y) => x.toLowerCase() === y.toLowerCase(),
    }).set("A", 1);
    return map.get("a").assert(isJust(strictEqualTo(1)));
  });

  test("make", () => {
    return numberEntries(HashMap([0, "a"], [1, "b"])).assert(
      deepEqualTo([
        [0, "a"],
        [1, "b"],
      ]),
    );
  });

  test("from", () => {
    return numberEntries(
      HashMap.from(
        new Map<number, string>([
          [0, "a"],
          [1, "b"],
        ]),
      ),
    ).assert(
      deepEqualTo([
        [0, "a"],
        [1, "b"],
      ]),
    );
  });

  test("empty", () => {
    return HashMap.empty<number, string>().size.assert(strictEqualTo(0));
  });

  test("fromFoldable", () => {
    const map = hashMapFromFoldable(
      [
        [0, "a"],
        [0, "b"],
        [1, "c"],
      ] as const,
      HashMap.empty<number, string>().config,
      { combine: (x: string, y: string) => x + y },
      ReadonlyArray.Foldable,
    );
    return numberEntries(map).assert(
      deepEqualTo([
        [0, "ab"],
        [1, "c"],
      ]),
    );
  });

  test("has", () => {
    const map = HashMap([key(0), value("a")]);
    return map.has(key(0)).assert(isTrue) && map.has(key(1)).assert(isFalse);
  });

  test("get", () => {
    const map = HashMap([key(0), value("a")]);
    return map.get(key(0)).assert(isJust(deepEqualTo(value("a")))) && map.get(key(1)).assert(isNothing);
  });

  test("set", () => {
    const map = HashMap.empty<Key, Value>().set(key(0), value("a"));
    return map.get(key(0)).assert(isJust(deepEqualTo(value("a"))));
  });

  test("mutation", () => {
    const map         = HashMap.empty();
    const mapEditable = map.editable;

    const mutableMap         = map.beginMutation;
    const mutableMapEditable = mutableMap.editable;

    const immutableMap         = mutableMap.endMutation;
    const immutableMapEditable = immutableMap.editable;

    return mapEditable.assert(isFalse) && mutableMapEditable.assert(isTrue) && immutableMapEditable.assert(isFalse);
  });

  test("mutate", () => {
    const map    = HashMap.empty<number, string>();
    const result = map.mutate((map) => {
      map.set(0, "a");
    });
    return result.get(0).assert(isJust(strictEqualTo("a"))) && result.get(1).assert(isNothing);
  });

  test("getHash", () => {
    const k   = key(0);
    const map = HashMap([k, value("a")]);
    return map.getHash(key(0), k[Symbol.hash]).assert(isJust(deepEqualTo(value("a"))));
  });

  test("hasHash", () => {
    const k   = key(0);
    const map = HashMap([k, value("a")]);
    return map.hasHash(key(0), k[Symbol.hash]).assert(isTrue) && map.hasHash(key(1), k[Symbol.hash]).assert(isFalse);
  });

  test("modifyHash", () => {
    const k   = key(0);
    const map = HashMap.empty<Key, Value>().modifyHash(k, k[Symbol.hash], () => Just(value("a")));
    return map.get(k).assert(isJust(deepEqualTo(value("a"))));
  });

  test("modify", () => {
    const map = HashMap([0, "a"]).modify(0, (v) => Just(`${v.value}!`));
    return map.get(0).assert(isJust(strictEqualTo("a!")));
  });

  test("remove", () => {
    const map = HashMap([0, "a"]).remove(0);
    return map.has(0).assert(isFalse);
  });

  test("removeMany", () => {
    return numberEntries(HashMap([0, "a"], [1, "b"], [2, "c"]).removeMany([0, 2])).assert(deepEqualTo([[1, "b"]]));
  });

  test("keys", () => {
    return Array.from(HashMap([0, "a"], [1, "b"]).keys)
      .sort((a, b) => a - b)
      .assert(deepEqualTo([0, 1]));
  });

  test("keySet", () => {
    const set = HashMap([0, "a"], [1, "b"]).keySet;
    return set.size.assert(strictEqualTo(2)) && set.has(0).assert(isTrue) && set.has(1).assert(isTrue);
  });

  test("toSet", () => {
    const set = HashMap([0, "a"], [1, "a"], [2, "b"]).toSet;
    return set.size.assert(strictEqualTo(2)) && set.has("a").assert(isTrue) && set.has("b").assert(isTrue);
  });

  test("toList", () => {
    return Array.from(HashMap([0, "a"], [1, "b"]).toList, ([k, v]) => [k, v] as [number, string])
      .sort(([a], [b]) => a - b)
      .assert(
        deepEqualTo([
          [0, "a"],
          [1, "b"],
        ]),
      );
  });

  test("toArray", () => {
    return HashMap([0, "a"], [1, "b"])
      .toArray.map(([k, v]) => [k, v] as [number, string])
      .sort(([a], [b]) => a - b)
      .assert(
        deepEqualTo([
          [0, "a"],
          [1, "b"],
        ]),
      );
  });

  test("values", () => {
    return Array.from(HashMap([0, "b"], [1, "a"]).values)
      .sort()
      .assert(deepEqualTo(["a", "b"]));
  });

  test("update", () => {
    const map = HashMap([0, "a"]).update(0, (v) => v + "!");
    return map.get(0).assert(isJust(strictEqualTo("a!")));
  });

  test("forEachWithIndex", () => {
    const result: Array<string> = [];
    HashMap([0, "a"], [1, "b"]).forEachWithIndex((k, v) => {
      result.push(`${k}:${v}`);
    });
    return result.sort().assert(deepEqualTo(["0:a", "1:b"]));
  });

  test("forEach", () => {
    const result: Array<string> = [];
    HashMap([0, "b"], [1, "a"]).forEach((v) => {
      result.push(v);
    });
    return result.sort().assert(deepEqualTo(["a", "b"]));
  });

  test("mapWithIndex", () => {
    return numberEntries(HashMap([0, 1], [1, 2]).mapWithIndex((k, v) => k + v)).assert(
      deepEqualTo([
        [0, 1],
        [1, 3],
      ]),
    );
  });

  test("map", () => {
    return numberEntries(HashMap([0, 1], [1, 2]).map((v) => v + 1)).assert(
      deepEqualTo([
        [0, 2],
        [1, 3],
      ]),
    );
  });

  test("flatMapWithIndex", () => {
    return numberEntries(HashMap([0, "a"], [1, "b"]).flatMapWithIndex((k, v) => HashMap([k + 10, v + "!"]))).assert(
      deepEqualTo([
        [10, "a!"],
        [11, "b!"],
      ]),
    );
  });

  test("flatMap", () => {
    const map1    = HashMap([key(0), value("a")], [key(1), value("bb")]);
    const result1 = map1.flatMap(({ s }) => {
      const newKey   = key(s.length);
      const newValue = value(s);
      return HashMap([newKey, newValue]);
    });
    return (
      result1.get(key(1)).assert(isJust(deepEqualTo(value("a")))) &&
      result1.get(key(2)).assert(isJust(deepEqualTo(value("bb")))) &&
      result1.get(key(3)).assert(isNothing)
    );
  });

  test("compact", () => {
    return numberEntries(HashMap([0, Just("a")], [1, Nothing<string>()]).compact).assert(deepEqualTo([[0, "a"]]));
  });

  test("separate", () => {
    const [left, right] = HashMap([0, Either.left<string, number>("a")], [1, Either.right<string, number>(1)]).separate;
    return numberEntries(left).assert(deepEqualTo([[0, "a"]])) && numberEntries(right).assert(deepEqualTo([[1, 1]]));
  });

  test("filterMapWithIndex", () => {
    return numberEntries(HashMap([0, 1], [1, 2]).filterMapWithIndex((k, v) => (k === 1 ? Just(v) : Nothing()))).assert(
      deepEqualTo([[1, 2]]),
    );
  });

  test("filterMap", () => {
    return numberEntries(HashMap([0, 1], [1, 2]).filterMap((v) => (v % 2 === 0 ? Just(v * 2) : Nothing()))).assert(
      deepEqualTo([[1, 4]]),
    );
  });

  test("filterWithIndex", () => {
    return numberEntries(HashMap([0, 1], [1, 2]).filterWithIndex((k, v) => k === v - 1)).assert(
      deepEqualTo([
        [0, 1],
        [1, 2],
      ]),
    );
  });

  test("filter", () => {
    return numberEntries(HashMap([0, 1], [1, 2]).filter((v) => v % 2 === 0)).assert(deepEqualTo([[1, 2]]));
  });

  test("partitionMapWithIndex", () => {
    const [left, right] = HashMap([0, 1], [1, 2]).partitionMapWithIndex((k, v) =>
      k === 0 ? Either.left(v) : Either.right(v),
    );
    return numberEntries(left).assert(deepEqualTo([[0, 1]])) && numberEntries(right).assert(deepEqualTo([[1, 2]]));
  });

  test("partitionMap", () => {
    const [left, right] = HashMap([0, 1], [1, 2]).partitionMap((v) => (v % 2 === 0 ? Either.right(v) : Either.left(v)));
    return numberEntries(left).assert(deepEqualTo([[0, 1]])) && numberEntries(right).assert(deepEqualTo([[1, 2]]));
  });

  test("partitionWithIndex", () => {
    const [left, right] = HashMap([0, 1], [1, 2]).partitionWithIndex((k, v) => k === v - 1);
    return (
      numberEntries(left).assert(deepEqualTo([] as Array<[number, number]>)) &&
      numberEntries(right).assert(
        deepEqualTo([
          [0, 1],
          [1, 2],
        ]),
      )
    );
  });

  test("partition", () => {
    const [left, right] = HashMap([0, 1], [1, 2]).partition((v) => v % 2 === 0);
    return numberEntries(left).assert(deepEqualTo([[0, 1]])) && numberEntries(right).assert(deepEqualTo([[1, 2]]));
  });

  test("foldLeftWithIndexWhile", () => {
    const visited: Array<number> = [];
    const result                 = HashMap([0, 1], [1, 2], [2, 3]).foldLeftWithIndexWhile(
      0,
      (_, sum, v) => {
        visited.push(v);
        return sum + v;
      },
      (sum) => sum < 3,
    );
    return result.assert(strictEqualTo(3)) && visited.length.assert(strictEqualTo(2));
  });

  test("foldLeftWithIndexWhile stops before folding when predicate fails", () => {
    const visited: Array<number> = [];
    const result                 = HashMap([0, 1]).foldLeftWithIndexWhile(
      0,
      (_, sum, v) => {
        visited.push(v);
        return sum + v;
      },
      () => false,
    );
    return result.assert(strictEqualTo(0)) && visited.length.assert(strictEqualTo(0));
  });

  test("foldLeftWithIndex", () => {
    return HashMap([0, 1], [1, 2])
      .foldLeftWithIndex(0, (k, sum, v) => sum + k + v)
      .assert(strictEqualTo(4));
  });

  test("foldLeftWhile", () => {
    const visited: Array<number> = [];
    const result                 = HashMap([0, 1], [1, 2], [2, 3]).foldLeftWhile(
      0,
      (sum, v) => {
        visited.push(v);
        return sum + v;
      },
      (sum) => sum < 3,
    );
    return result.assert(strictEqualTo(3)) && visited.length.assert(strictEqualTo(2));
  });

  test("foldLeftWhile stops before folding when predicate fails", () => {
    const visited: Array<number> = [];
    const result                 = HashMap([0, 1]).foldLeftWhile(
      0,
      (sum, v) => {
        visited.push(v);
        return sum + v;
      },
      () => false,
    );
    return result.assert(strictEqualTo(0)) && visited.length.assert(strictEqualTo(0));
  });

  test("foldLeft", () => {
    return HashMap([0, 1], [1, 2])
      .foldLeft(0, (sum, v) => sum + v)
      .assert(strictEqualTo(3));
  });

  test("findWithIndex", () => {
    return HashMap([0, 1], [1, 2])
      .findWithIndex((k, v) => k === 1 && v === 2)
      .assert(isJust(strictEqualTo(2)));
  });

  test("find", () => {
    return HashMap([0, 1], [1, 2])
      .find((v) => v === 1)
      .assert(isJust(strictEqualTo(1)));
  });

  test("traverseWithIndex", () => {
    const result = HashMap([0, 1], [1, 2]).traverseWithIndex((k, v) => Just(k + v));
    return result.assert(isJust(deepEqualTo(HashMap([0, 1], [1, 3]))));
  });

  test("traverse", () => {
    const result = HashMap([0, 1], [1, 2]).traverse((v) => Just(v + 1));
    return result.assert(isJust(deepEqualTo(HashMap([0, 2], [1, 3]))));
  });

  test("unsafeGet", () => {
    return HashMap([0, "a"]).unsafeGet(0)!.assert(strictEqualTo("a"));
  });

  test("witherWithIndex", () => {
    const result = HashMap([0, 1], [1, 2]).witherWithIndex((k, v) => Just(k === 1 ? Just(v) : Nothing()));
    return result.assert(isJust(deepEqualTo(HashMap([1, 2]))));
  });

  test("wither", () => {
    const result = HashMap([0, 1], [1, 2]).wither((v) => Just(v % 2 === 0 ? Just(v) : Nothing()));
    return result.assert(isJust(deepEqualTo(HashMap([1, 2]))));
  });

  test("wiltWithIndex", () => {
    const result = HashMap([0, 1], [1, 2]).wiltWithIndex((k, v) => Just(k === 0 ? Either.left(v) : Either.right(v)));
    return result.assert(isJust(deepEqualTo([HashMap([0, 1]), HashMap([1, 2])] as const)));
  });

  test("wilt", () => {
    const result = HashMap([0, 1], [1, 2]).wilt((v) => Just(v % 2 === 0 ? Either.right(v) : Either.left(v)));
    return result.assert(isJust(deepEqualTo([HashMap([0, 1]), HashMap([1, 2])] as const)));
  });

  test("unionWith", () => {
    return numberEntries(
      HashMap([0, 1]).unionWith(
        [
          [0, 2],
          [1, 3],
        ],
        (x, y) => x + y,
      ),
    ).assert(
      deepEqualTo([
        [0, 3],
        [1, 3],
      ]),
    );
  });

  test("union", () => {
    return numberEntries(
      HashMap([0, 1]).union([
        [0, 2],
        [1, 3],
      ]),
    ).assert(
      deepEqualTo([
        [0, 2],
        [1, 3],
      ]),
    );
  });

  test("pop", () => {
    const result = HashMap([0, "a"], [1, "b"]).pop(0);
    return (
      result.isJust().assert(isTrue) &&
      result.value![0].assert(strictEqualTo("a")) &&
      numberEntries(result.value![1]).assert(deepEqualTo([[1, "b"]]))
    );
  });

  suite("hamt_plus", () => {
    const insert = Array.from("nUp^hwWxSfHmglb_VZGoFQakjrBAy\\RDic]C[estJEqvMTNLKYdPuIO`X");
    const remove = Array.from("wmQRiKPYDgyLb[atjWJGqrpUvhS_dxIFfnB\\kVNlXA]sZO^o`HEeMuTcC");
    const words  = `The Time Traveller for so it will be convenient to speak of him was expounding a recondite
      matter us His grey eyes shone twinkled his usually pale face flushed animated`.split(/\s+/);
    const keys = `hiymmhdhq hzyghyg hzieut mjnaup tinjxpys kwpcqm vxeusxcg faybuua lycfxflwft tnwtzj
      lrvycc flaqdhqkj ngkmhejrm jkqotnew tvnxhguhn frisdgmgwk xqhakqug cncoahk zczoqcfqy czlfnbl
      comrfarx xkxedunf szzmuwuuu mcqhmf zqyjwwjba kqoxvzky mihnuv shydgsfmpp rdokftl hzkpejjor
      uuwfazpud wauyyr nhfzckr kmfdpcdgwi twhbuhpgp eyzbrtjwa aqdohkac mteeptl lmyxutoqg ijqumqzsq
      qwpqnsp yklnknl byjxqzl ryptefqr fhplnoi uvflmypxsa xsenqm kpquygdx ztsfcuy xjrtyl
      elzgmbcsfs tksobwth nxfktmbn qsiqzdl ztfxghd blekwtpzg ogtwty jvwzhjwmnl xiqset yaeazzw
      megtbspnvy afjowwuv ysaldydgvx vrejaghyy ogwjrroeiu alvdrg lytqpgdnt yaiedb czrtsqh bfvxsoxvql
      vpfaam kbiyel vwwubrdqx iwhibpcqm jrhkkzw ajezbycwg asubyu ctdjnchw gbzbbmdug njxcfr
      mddyfqb xgtthksh cocjuvwrjm xnwuoczjnh nqehrflx szyfto vpmynbgdo zourijqabw olujjqqkxy rifpiaoqrj
      ahurel rqfdytylz ymgpnp qevprue sjttddstx uqjuyyu mkwxsgg aesdxulaw nwtfbe duyksei`.split(/\s+/);
    const order = [
      62, 6, 52, 79, 89, 1, 94, 16, 10, 21, 70, 99, 7, 81, 63, 73, 53, 50, 25, 26, 78, 29, 28, 13, 35, 77, 84, 51, 15,
      36, 96, 92, 69, 18, 88, 12, 20, 58, 14, 48, 17, 4, 82, 76, 42, 5, 9, 86, 87, 43, 61, 2, 66, 41, 68, 56, 54, 74,
      22, 34, 3, 57, 31, 72, 91, 95, 23, 90, 32, 71, 85, 80, 60, 11, 0, 55, 46, 40, 37, 67, 75, 64, 97, 27, 49, 93, 47,
      38, 83, 59, 65, 30, 98, 8, 44, 24, 19, 39, 45, 33,
    ];

    function setHash(map: HashMap<string, number>, key: string, hash: number, value: number) {
      return map.modifyHash(key, hash, () => Just(value));
    }

    function removeHash(map: HashMap<string, number>, key: string, hash: number) {
      return map.modifyHash(key, hash, () => Nothing());
    }

    function sorted<A>(items: Iterable<A>) {
      return Array.from(items).sort();
    }

    const alphabet = Array.from({ length: 58 }, (_, i) => String.fromCharCode(65 + i));

    suite("size", () => {
      test.for([
        { name: "unordered insert and shuffled removal", explicit: false },
        { name: "array-node hashes 0..56", explicit: true },
      ])("$name", ({ explicit }) => {
        let map     = HashMap.empty<string, number>();
        const sizes = [map.size];
        for (const [i, k] of insert.entries()) {
          map = explicit ? setHash(map, k, i, i) : map.set(k, i);
          sizes.push(map.size);
        }
        for (const [i, k] of (explicit ? insert : remove).entries()) {
          map = explicit ? removeHash(map, k, i) : map.remove(k);
          sizes.push(map.size);
        }
        const expected = Array.from({ length: 115 }, (_, i) => 57 - Math.abs(57 - i));
        return sizes.assert(deepEqualTo(expected));
      });
    });

    suite("isEmpty", () => {
      test("removing two entries", () => {
        const map = HashMap(["a", 1], ["b", 2]);
        const one = map.remove("a");
        return map.isEmpty.assert(isFalse) && one.isEmpty.assert(isFalse) && one.remove("b").isEmpty.assert(isTrue);
      });

      test("removing two colliding entries", () => {
        const map = setHash(setHash(HashMap.empty(), "a", 0, 1), "b", 0, 2);
        const one = removeHash(map, "a", 0);
        return (
          map.isEmpty.assert(isFalse) && one.isEmpty.assert(isFalse) && removeHash(one, "b", 0).isEmpty.assert(isTrue)
        );
      });

      test("only empty before insertion and after the last shuffled removal", () => {
        let map          = HashMap.empty<string, number>();
        const emptySteps = [map.isEmpty];
        for (const k of insert) {
          map = map.set(k, 1);
          emptySteps.push(map.isEmpty);
        }
        for (const k of remove) {
          map = map.remove(k);
          emptySteps.push(map.isEmpty);
        }
        return emptySteps.assert(deepEqualTo([true, ...Array(113).fill(false), true]));
      });
    });

    suite("has", () => {
      test("empty", HashMap.empty<string, number>().has("a").assert(isFalse));

      test("presence does not depend on the stored value", () => {
        const values = [3, false, null, undefined];
        let map      = HashMap.empty<number, (typeof values)[number]>();
        for (const [i, v] of values.entries()) {
          map = map.set(i, v);
        }
        return values.every((_, i) => map.has(i)).assert(isTrue);
      });

      test("alternating character codes from A to z", () => {
        let map = HashMap.empty<string, number>();
        for (const [i, k] of alphabet.entries()) {
          if (i % 2 === 0) {
            map = map.set(k, i);
          }
        }
        return alphabet.map((k) => map.has(k)).assert(deepEqualTo(alphabet.map((_, i) => i % 2 === 0)));
      });
    });

    suite("get", () => {
      test("empty", HashMap.empty<string, number>().get("a").assert(isNothing));

      test("getHash hits and misses in array nodes", () => {
        let map = HashMap.empty<string, number>();
        for (const [i, k] of insert.entries()) {
          map = setHash(map, k, i, i);
        }
        return (
          insert.map((k, i) => map.getHash(k, i)).assert(deepEqualTo(insert.map((_, i) => Just(i)))) &&
          insert.every((k, i) => map.getHash(k + k, i).isNothing()).assert(isTrue)
        );
      });
    });

    const empty     = HashMap.empty<string, number>();
    const single    = empty.set("a", 3);
    const collision = setHash(setHash(empty, "a", 0, 3), "b", 0, 5);
    const unordered = insert.reduce((map, k, i) => map.set(k, i), empty);

    const large = empty.mutate((map) => {
      for (let i = 0; i < 20_000; i++) {
        map.set(String(i), i);
      }
    });

    const sum = (20_000 * 19_999) / 2;

    suite("entries", () => {
      test("empty iterator is done and for..of visits nothing", () => {
        const entries = [];
        for (const entry of empty) {
          entries.push(entry);
        }
        return empty[Symbol.iterator]().next().done!.assert(isTrue) && entries.assert(deepEqualTo([]));
      });

      test("single entry via next and Array.from", () => {
        const it    = single[Symbol.iterator]();
        const first = it.next();
        return (
          first.assert(deepEqualTo({ done: false, value: ["a", 3] } as const)) &&
          it.next().done!.assert(isTrue) &&
          Array.from(single).assert(deepEqualTo([["a", 3]]))
        );
      });

      test.for([
        { name: "three entries in any order", pinned: false },
        { name: "three hash-0 entries", pinned: true },
      ])("$name", ({ pinned }) => {
        const map     = pinned ? setHash(collision, "c", 0, 7) : single.set("b", 5).set("c", 7);
        const it      = map[Symbol.iterator]();
        const steps   = [it.next(), it.next(), it.next()];
        const entries = steps.map((step) => step.value);
        const expected: Array<readonly [string, number]> = pinned
          ? [
              ["b", 5],
              ["a", 3],
              ["c", 7],
            ]
          : [
              ["a", 3],
              ["b", 5],
              ["c", 7],
            ];
        return (
          steps.every((step) => step.done === false).assert(isTrue) &&
          it.next().done!.assert(isTrue) &&
          (pinned ? entries : sorted(entries)).assert(deepEqualTo(expected)) &&
          (pinned ? Array.from(map) : sorted(map)).assert(deepEqualTo(expected))
        );
      });

      test("for..of sums 20,000 entries", () => {
        let total = 0;
        for (const [, v] of large) {
          total += v;
        }
        return total.assert(strictEqualTo(sum));
      });
    });

    suite("keys", () => {
      test("empty", Array.from(empty.keys).assert(deepEqualTo([])));
      test("single", Array.from(single.keys).assert(deepEqualTo(["a"])));
      test("hash-0 collision", Array.from(collision.keys).assert(deepEqualTo(["b", "a"])));
      test("unordered inserts", sorted(unordered.keys).assert(deepEqualTo(sorted(insert))));
    });

    suite("values", () => {
      test("empty", Array.from(empty.values).assert(deepEqualTo([])));
      test("single", Array.from(single.values).assert(deepEqualTo([3])));
      test("hash-0 collision", Array.from(collision.values).assert(deepEqualTo([5, 3])));
      test("duplicate values", Array.from(single.set("b", 3).values).assert(deepEqualTo([3, 3])));
      test("unordered inserts", sorted(unordered.values).assert(deepEqualTo(sorted(insert.keys()))));
    });

    suite("foldLeft", () => {
      test("sums 20,000 entries", large.foldLeft(0, (total, v) => total + v).assert(strictEqualTo(sum)));
    });

    suite("forEach", () => {
      test("does not call the callback on empty", () => {
        let visits = 0;
        empty.forEach(() => {
          visits++;
        });
        return visits.assert(strictEqualTo(0));
      });

      test("sums 20,000 entries", () => {
        let total = 0;
        large.forEach((v) => {
          total += v;
        });
        return total.assert(strictEqualTo(sum));
      });
    });

    const constantHash = HashMap.makeWith<string, number>({ hash: () => 0, equals: (x, y) => x === y });
    const byId         = HashMap.makeWith<{ id: number }, number>({ hash: () => 0, equals: (x, y) => x.id === y.id });

    suite("set", () => {
      test("adding and overwriting a middle entry preserve earlier maps", () => {
        const pair    = single.set("b", 5);
        const three   = pair.set("c", 7);
        const changed = three.set("b", 50);
        return (
          single.get("b").assert(isNothing) &&
          pair.get("b").assert(isJust(strictEqualTo(5))) &&
          three.get("b").assert(isJust(strictEqualTo(5))) &&
          sorted(changed).assert(
            deepEqualTo([
              ["a", 3],
              ["b", 50],
              ["c", 7],
            ]),
          )
        );
      });

      test("makeWith uses the supplied hash", () => {
        const map = constantHash.set("a", 3).set("b", 5);
        return (
          map.getHash("a", 0).assert(isJust(strictEqualTo(3))) && map.getHash("b", 0).assert(isJust(strictEqualTo(5)))
        );
      });

      test("makeWith compares distinct keys by id", () => {
        const map = byId.set({ id: 1 }, 3).set({ id: 1 }, 5);
        return map.size.assert(strictEqualTo(1)) && map.get({ id: 1 }).assert(isJust(strictEqualTo(5)));
      });

      test("unordered inserts", insert.map((k) => unordered.get(k)).assert(deepEqualTo(insert.map((_, i) => Just(i)))));

      test("ordered inserts from A to z", () => {
        const map = alphabet.reduce((m, k) => m.set(k, k.charCodeAt(0)), empty);
        return alphabet.map((k) => map.get(k)).assert(deepEqualTo(alphabet.map((k) => Just(k.charCodeAt(0)))));
      });

      test("same value preserves single, branched and colliding maps", () => {
        const three = single.set("b", 5).set("c", 7);
        const pair  = constantHash.set("a", 3).set("b", 5);
        return (
          (single.set("a", 3) === single).assert(isTrue) &&
          (three.set("b", 5) === three).assert(isTrue) &&
          (pair.set("a", 3) === pair).assert(isTrue)
        );
      });
    });

    suite("modify", () => {
      test("inserts into empty and updates without changing the original", () => {
        const map  = empty.modify("a", () => Just(3));
        const next = map.modify("a", (v) => v.map((n) => n + 1));
        return (
          empty.isEmpty.assert(isTrue) &&
          map.get("a").assert(isJust(strictEqualTo(3))) &&
          next.get("a").assert(isJust(strictEqualTo(4)))
        );
      });

      test("inserts an absent third key persistently", () => {
        const pair = single.set("b", 5);
        const next = pair.modify("c", () => Just(7));
        return (
          pair.get("c").assert(isNothing) &&
          pair.size.assert(strictEqualTo(2)) &&
          sorted(next).assert(
            deepEqualTo([
              ["a", 3],
              ["b", 5],
              ["c", 7],
            ]),
          )
        );
      });

      test("modifyHash updates both colliding keys and inserts a third", () => {
        const next = collision
          .modifyHash("a", 0, (v) => v.map((n) => n + 1))
          .modifyHash("b", 0, (v) => v.map((n) => n + 2))
          .modifyHash("c", 0, () => Just(9));
        return (
          next.getHash("a", 0).assert(isJust(strictEqualTo(4))) &&
          next.getHash("b", 0).assert(isJust(strictEqualTo(7))) &&
          next.getHash("c", 0).assert(isJust(strictEqualTo(9)))
        );
      });

      function firstLeaf(map: typeof byId) {
        const root = map.root;
        if (root._tag === "LeafNode") {
          return root;
        }
        if (root._tag === "CollisionNode") {
          return root.children.find((leaf) => leaf.key.id === 1);
        }
      }

      test.for([
        { shape: "standalone", method: "modify" },
        { shape: "standalone", method: "modifyHash" },
        { shape: "collision", method: "modify" },
        { shape: "collision", method: "modifyHash" },
      ] as const)("$method with a fresh Just preserves the $shape leaf and representative", ({ shape, method }) => {
        const key   = { id: 1 };
        const other = { id: 1 };
        const one   = byId.set(key, 3);
        const base  = shape === "standalone" ? one : one.set({ id: 2 }, 5);
        const root  = base.root;
        const leaf  = firstLeaf(base);
        const next  = method === "modify" ? base.modify(other, () => Just(3)) : base.modifyHash(other, 0, () => Just(3));
        return (
          (next === base).assert(isTrue) &&
          (next.root === root).assert(isTrue) &&
          (firstLeaf(next) === leaf).assert(isTrue) &&
          (leaf?.key === key).assert(isTrue)
        );
      });

      test.for(["standalone", "collision"] as const)("only the original Maybe preserves a %s NaN leaf", (shape) => {
        const key     = { id: 1 };
        const other   = { id: 1 };
        const one     = byId.set(key, NaN);
        const base    = shape === "standalone" ? one : one.set({ id: 2 }, 5);
        const leaf    = firstLeaf(base);
        const same    = base.modify(other, (v) => v);
        const changed = [base.set(other, NaN), base.modify(other, () => Just(NaN))];
        return (
          (same === base).assert(isTrue) &&
          (firstLeaf(same) === leaf).assert(isTrue) &&
          (leaf?.key === key).assert(isTrue) &&
          changed
            .every((m) => {
              const value = m.get(key);
              return (
                m !== base &&
                firstLeaf(m) !== leaf &&
                firstLeaf(m)?.key === other &&
                value.isJust() &&
                Number.isNaN(value.value)
              );
            })
            .assert(isTrue)
        );
      });
    });

    suite("remove", () => {
      test("absent keys preserve empty, nonempty and colliding maps", () => {
        return (
          (empty.remove("a") === empty).assert(isTrue) &&
          (single.remove("b") === single).assert(isTrue) &&
          (removeHash(collision, "c", 0) === collision).assert(isTrue)
        );
      });

      test("removing from one or two entries preserves the originals", () => {
        const pair = single.set("b", 5);
        const none = single.remove("a");
        const one  = pair.remove("a");
        return (
          none.isEmpty.assert(isTrue) &&
          single.get("a").assert(isJust(strictEqualTo(3))) &&
          Array.from(one).assert(deepEqualTo([["b", 5]])) &&
          pair.get("a").assert(isJust(strictEqualTo(3)))
        );
      });

      test("removing one explicit hash-0 entry preserves the collision", () => {
        const next = removeHash(collision, "a", 0);
        return (
          collision.getHash("a", 0).assert(isJust(strictEqualTo(3))) &&
          next.getHash("a", 0).assert(isNothing) &&
          next.getHash("b", 0).assert(isJust(strictEqualTo(5)))
        );
      });

      test("uses a custom constant hash", () => {
        const map = constantHash.set("a", 3).set("b", 5).set("c", 7).remove("b");
        return (
          map.get("b").assert(isNothing) &&
          sorted(map).assert(
            deepEqualTo([
              ["a", 3],
              ["c", 7],
            ]),
          )
        );
      });

      test("every shuffled removal leaves exactly the remaining keys", () => {
        let map       = unordered;
        const removed = new Set<string>();
        const valid   = remove.every((k) => {
          map = map.remove(k);
          removed.add(k);
          return insert.every((key, i) => {
            const value = map.get(key);
            return removed.has(key) ? value.isNothing() : value.isJust() && value.value === i;
          });
        });
        return valid.assert(isTrue) && map.isEmpty.assert(isTrue);
      });

      test("100-key removal permutation ends empty", () => {
        let map     = keys.reduce((m, k, i) => m.set(k, i), empty);
        const sizes = [map.size];
        for (const i of order) {
          map = map.remove(keys[i]!);
          sizes.push(map.size);
        }
        return sizes.assert(deepEqualTo(Array.from({ length: 101 }, (_, i) => 100 - i))) && map.isEmpty.assert(isTrue);
      });
    });

    suite("mutation", () => {
      test("a batch on empty cannot be changed by a subsequent set", () => {
        const batch = empty.mutate((m) => {
          m.set("a", 3).set("b", 5);
        });
        const next = batch.set("a", 100);
        return (
          empty.isEmpty.assert(isTrue) &&
          sorted(batch).assert(
            deepEqualTo([
              ["a", 3],
              ["b", 5],
            ]),
          ) &&
          sorted(next).assert(
            deepEqualTo([
              ["a", 100],
              ["b", 5],
            ]),
          )
        );
      });

      test("only the final endMutation freezes the map and extra ends do not underflow", () => {
        const outer   = empty.beginMutation;
        const inner   = outer.beginMutation;
        const depths  = [empty._editable, outer._editable, inner._editable];
        const inPlace = inner.editable && inner.set("a", 3) === inner;
        const once    = inner.endMutation;
        depths.push(once._editable);
        const stillMutable = once.editable && once.set("b", 5) === once;
        const done         = once.endMutation;
        depths.push(done._editable);
        const next  = done.set("a", 30);
        const extra = done.endMutation;
        depths.push(extra._editable);
        const reopened = extra.beginMutation;
        return (
          depths.assert(deepEqualTo([0, 1, 2, 1, 0, 0])) &&
          [empty.edit, outer.edit, inner.edit, reopened.edit].assert(deepEqualTo([0, 1, 2, 3])) &&
          (inner === once && once === done && done === extra).assert(isTrue) &&
          inPlace.assert(isTrue) &&
          stillMutable.assert(isTrue) &&
          done.editable.assert(isFalse) &&
          (next !== done).assert(isTrue) &&
          sorted(done).assert(
            deepEqualTo([
              ["a", 3],
              ["b", 5],
            ]),
          ) &&
          reopened.editable.assert(isTrue) &&
          (reopened.set("c", 7) === reopened).assert(isTrue) &&
          reopened.get("c").assert(isJust(strictEqualTo(7)))
        );
      });

      test("chained batches preserve the original and each previous result", () => {
        const h  = empty.set("a", 100);
        const h1 = h.mutate((m) => {
          m.set("a", 3).set("b", 5);
        });
        const h2 = h1.mutate((m) => {
          m.set("a", 30).set("b", 50);
        });
        return (
          Array.from(h).assert(deepEqualTo([["a", 100]])) &&
          sorted(h1).assert(
            deepEqualTo([
              ["a", 3],
              ["b", 5],
            ]),
          ) &&
          sorted(h2).assert(
            deepEqualTo([
              ["a", 30],
              ["b", 50],
            ]),
          )
        );
      });

      function addWords(map: HashMap<string, string>) {
        for (const word of words) {
          map.set(word, word);
        }
      }

      test("a second batch adds doubled keys without changing the first 30 words", () => {
        const first  = HashMap.empty<string, string>().mutate(addWords);
        const second = first.mutate((m) => {
          for (const word of words) {
            m.set(word + word, word);
          }
        });
        const expected = words.map((word) => Just(word));
        return (
          first.size.assert(strictEqualTo(30)) &&
          second.size.assert(strictEqualTo(60)) &&
          words.map((word) => first.get(word)).assert(deepEqualTo(expected)) &&
          words.map((word) => second.get(word)).assert(deepEqualTo(expected)) &&
          words.map((word) => second.get(word + word)).assert(deepEqualTo(expected))
        );
      });

      test("inserts and removes 30 words in one batch", () => {
        let inserted = 0;
        const result = HashMap.empty<string, string>().mutate((m) => {
          addWords(m);
          inserted = m.size;
          for (const word of words) {
            m.remove(word);
          }
        });
        return inserted.assert(strictEqualTo(30)) && result.isEmpty.assert(isTrue);
      });
    });
  });

  suite("trie structure and compatibility regressions", () => {
    interface TaggedKey {
      readonly id: number;
      readonly tag: string;
    }

    function taggedKey(id: number, tag = `${id}`): TaggedKey {
      return { id, tag };
    }

    function customHashEq(hashFn: (k: TaggedKey) => number): HashEq<TaggedKey> {
      return {
        hash: hashFn,
        equals: (x, y) => x.id === y.id,
      };
    }

    const zeroHash     = customHashEq(() => 0);
    const identityHash = customHashEq((k) => k.id);

    function findEntry(map: HashMap<TaggedKey, number>, id: number): readonly [TaggedKey, number] | undefined {
      for (const entry of map) {
        if (entry[0].id === id) return entry;
      }
      return undefined;
    }

    function makeTwoEntryCollision(editable: boolean): [HashMap<TaggedKey, number>, TaggedKey, TaggedKey] {
      const k1 = taggedKey(1, "a");
      const k2 = taggedKey(2, "b");
      if (editable) {
        const map = HashMap.makeWith<TaggedKey, number>(zeroHash).beginMutation;
        map.set(k1, 10);
        map.set(k2, 20);
        return [map, k1, k2];
      }
      const map = HashMap.makeWith<TaggedKey, number>(zeroHash).set(k1, 10).set(k2, 20);
      return [map, k1, k2];
    }

    suite("collision insertion (R4.1, R4.2)", () => {
      test("inserts a third absent key into an existing collision persistently", () => {
        const [base, k1, k2] = makeTwoEntryCollision(false);
        const k3             = taggedKey(3, "c");
        const updated        = base.set(k3, 30);

        return (
          base.size.assert(strictEqualTo(2)) &&
          base.get(k3).assert(isNothing) &&
          updated.size.assert(strictEqualTo(3)) &&
          updated.get(k1).assert(isJust(strictEqualTo(10))) &&
          updated.get(k2).assert(isJust(strictEqualTo(20))) &&
          updated.get(k3).assert(isJust(strictEqualTo(30))) &&
          Array.from(updated).length.assert(strictEqualTo(3))
        );
      });

      test("inserts a third absent key into an existing collision transiently", () => {
        const [map, k1, k2] = makeTwoEntryCollision(true);
        const k3            = taggedKey(3, "c");
        map.set(k3, 30);
        const done = map.endMutation;

        return (
          done.size.assert(strictEqualTo(3)) &&
          done.get(k1).assert(isJust(strictEqualTo(10))) &&
          done.get(k2).assert(isJust(strictEqualTo(20))) &&
          done.get(k3).assert(isJust(strictEqualTo(30))) &&
          Array.from(done).length.assert(strictEqualTo(3))
        );
      });

      test("does not insert absent key into collision when callback returns Nothing", () => {
        const [base] = makeTwoEntryCollision(false);
        const k3     = taggedKey(3, "c");
        let received: Maybe<number> | undefined;
        const result = base.modify(k3, (v) => {
          received = v;
          return Nothing();
        });

        return (
          received!.assert(isNothing) &&
          result.size.assert(strictEqualTo(2)) &&
          result.get(k3).assert(isNothing) &&
          (result === base).assert(isTrue)
        );
      });

      test("merges a different-hash key beneath an existing collision persistently", () => {
        const k1   = taggedKey(0b0_00001, "a");
        const k2   = taggedKey(0b1_00001, "b");
        const k3   = taggedKey(0b0_00010, "c");
        const cfg  = customHashEq((k) => ((k.id & 0b11111) === 1 ? 1 : 2));
        const base = HashMap.makeWith<TaggedKey, number>(cfg).set(k1, 10).set(k2, 20);
        const next = base.set(k3, 30);

        return (
          base.size.assert(strictEqualTo(2)) &&
          base.get(k3).assert(isNothing) &&
          next.size.assert(strictEqualTo(3)) &&
          next.get(k1).assert(isJust(strictEqualTo(10))) &&
          next.get(k2).assert(isJust(strictEqualTo(20))) &&
          next.get(k3).assert(isJust(strictEqualTo(30)))
        );
      });

      test("merges a different-hash key beneath an existing collision transiently", () => {
        const k1  = taggedKey(1, "a");
        const k2  = taggedKey(2, "b");
        const k3  = taggedKey(3, "c");
        const cfg = customHashEq((k) => (k.id === 3 ? 2 : 1));
        const map = HashMap.makeWith<TaggedKey, number>(cfg).beginMutation;
        map.set(k1, 10);
        map.set(k2, 20);
        map.set(k3, 30);
        const done = map.endMutation;

        return (
          done.size.assert(strictEqualTo(3)) &&
          done.get(k1).assert(isJust(strictEqualTo(10))) &&
          done.get(k2).assert(isJust(strictEqualTo(20))) &&
          done.get(k3).assert(isJust(strictEqualTo(30)))
        );
      });

      test("does not merge different-hash key beneath collision when callback returns Nothing", () => {
        const k1     = taggedKey(1, "a");
        const k2     = taggedKey(2, "b");
        const k3     = taggedKey(3, "c");
        const cfg    = customHashEq((k) => (k.id === 3 ? 2 : 1));
        const base   = HashMap.makeWith<TaggedKey, number>(cfg).set(k1, 10).set(k2, 20);
        const result = base.modify(k3, () => Nothing());

        return (
          result.size.assert(strictEqualTo(2)) && result.get(k3).assert(isNothing) && (result === base).assert(isTrue)
        );
      });
    });

    suite("shared hash fragments (R2.3)", () => {
      test("retains and retrieves entries sharing lower 5-bit fragments across levels", () => {
        const k1  = taggedKey(0b00001, "l1");
        const k2  = taggedKey(0b00001 | (1 << 5), "l2");
        const k3  = taggedKey(0b00001 | (1 << 10), "l3");
        const k4  = taggedKey(0b00001 | (1 << 15), "l4");
        const map = HashMap.makeWith<TaggedKey, number>(identityHash).set(k1, 1).set(k2, 2).set(k3, 3).set(k4, 4);

        const removed = map.remove(k2);
        return (
          map.size.assert(strictEqualTo(4)) &&
          map.get(k1).assert(isJust(strictEqualTo(1))) &&
          map.get(k2).assert(isJust(strictEqualTo(2))) &&
          map.get(k3).assert(isJust(strictEqualTo(3))) &&
          map.get(k4).assert(isJust(strictEqualTo(4))) &&
          removed.size.assert(strictEqualTo(3)) &&
          removed.get(k1).assert(isJust(strictEqualTo(1))) &&
          removed.get(k2).assert(isNothing) &&
          removed.get(k3).assert(isJust(strictEqualTo(3))) &&
          removed.get(k4).assert(isJust(strictEqualTo(4))) &&
          Array.from(removed).length.assert(strictEqualTo(3))
        );
      });
    });

    suite("dense-slot occupancy and packing (R4.3, R4.4, R4.5, R4.6)", () => {
      test("persistent expansion, unassigned slot ops, packing, and collapse", () => {
        let map = HashMap.makeWith<TaggedKey, number>(identityHash);
        for (let i = 0; i < 17; i++) {
          map = map.set(taggedKey(i), i * 10);
        }

        const expandedTag  = map.root._tag;
        const expandedSize = map.root._tag === "ArrayNode" ? map.root.size : -1;

        const afterMissing     = map.remove(taggedKey(20));
        const afterMissingSize = afterMissing.root._tag === "ArrayNode" ? afterMissing.root.size : -1;

        const afterSlot20     = map.set(taggedKey(20), 200);
        const afterSlot20Size = afterSlot20.root._tag === "ArrayNode" ? afterSlot20.root.size : -1;

        let packed = map;
        for (let i = 16; i >= 8; i--) {
          packed = packed.remove(taggedKey(i));
        }

        const packedTag         = packed.root._tag;
        const packedChildrenLen = packed.root._tag === "IndexedNode" ? packed.root.children.length : -1;
        const packedEntries     = Array.from(packed, ([k, v]) => [k.id, v] as [number, number]).sort(([a], [b]) => a - b);
        const foldedEntries: Array<[number, number]> = [];
        packed.foldLeftWithIndex(undefined as void, (k, _, v) => {
          foldedEntries.push([k.id, v]);
        });
        foldedEntries.sort(([a], [b]) => a - b);

        let allLookupOk = true;
        for (let i = 0; i < 8; i++) {
          if (packed.get(taggedKey(i)).value !== i * 10) allLookupOk = false;
        }

        let single = packed;
        for (let i = 7; i >= 1; i--) {
          single = single.remove(taggedKey(i));
        }
        const singleTag = single.root._tag;
        const emptied   = single.remove(taggedKey(0));

        return (
          expandedTag.assert(strictEqualTo("ArrayNode")) &&
          expandedSize.assert(strictEqualTo(17)) &&
          afterMissingSize.assert(strictEqualTo(17)) &&
          afterMissing.size.assert(strictEqualTo(17)) &&
          afterSlot20Size.assert(strictEqualTo(18)) &&
          afterSlot20.size.assert(strictEqualTo(18)) &&
          afterSlot20.get(taggedKey(20)).assert(isJust(strictEqualTo(200))) &&
          packedTag.assert(strictEqualTo("IndexedNode")) &&
          packedChildrenLen.assert(strictEqualTo(8)) &&
          packed.size.assert(strictEqualTo(8)) &&
          allLookupOk.assert(isTrue) &&
          packedEntries.assert(
            deepEqualTo([
              [0, 0],
              [1, 10],
              [2, 20],
              [3, 30],
              [4, 40],
              [5, 50],
              [6, 60],
              [7, 70],
            ]),
          ) &&
          foldedEntries.assert(deepEqualTo(packedEntries)) &&
          singleTag.assert(strictEqualTo("LeafNode")) &&
          emptied.root._tag.assert(strictEqualTo("EmptyNode")) &&
          emptied.isEmpty.assert(isTrue) &&
          emptied.size.assert(strictEqualTo(0))
        );
      });

      test("transient expansion, unassigned slot ops, packing, and collapse", () => {
        const map = HashMap.makeWith<TaggedKey, number>(identityHash).beginMutation;
        for (let i = 0; i < 17; i++) {
          map.set(taggedKey(i), i * 10);
        }

        const expandedTag  = map.root._tag;
        const expandedSize = map.root._tag === "ArrayNode" ? map.root.size : -1;

        map.remove(taggedKey(20));
        const afterMissingSize = map.root._tag === "ArrayNode" ? map.root.size : -1;

        map.set(taggedKey(20), 200);
        const afterSlot20Size = map.root._tag === "ArrayNode" ? map.root.size : -1;

        for (let i = 16; i >= 8; i--) {
          map.remove(taggedKey(i));
        }
        map.remove(taggedKey(20));

        const packedTag         = map.root._tag;
        const packedChildrenLen = map.root._tag === "IndexedNode" ? map.root.children.length : -1;
        const packedSize        = map.size;

        for (let i = 7; i >= 1; i--) {
          map.remove(taggedKey(i));
        }
        const singleTag = map.root._tag;
        map.remove(taggedKey(0));
        const done = map.endMutation;

        return (
          expandedTag.assert(strictEqualTo("ArrayNode")) &&
          expandedSize.assert(strictEqualTo(17)) &&
          afterMissingSize.assert(strictEqualTo(17)) &&
          afterSlot20Size.assert(strictEqualTo(18)) &&
          packedTag.assert(strictEqualTo("IndexedNode")) &&
          packedChildrenLen.assert(strictEqualTo(8)) &&
          packedSize.assert(strictEqualTo(8)) &&
          singleTag.assert(strictEqualTo("LeafNode")) &&
          done.root._tag.assert(strictEqualTo("EmptyNode")) &&
          done.isEmpty.assert(isTrue) &&
          done.size.assert(strictEqualTo(0))
        );
      });
    });

    suite("transient collision collapse (R4.7)", () => {
      test("collapses owned 2-entry collision to surviving leaf and handles transient last removal", () => {
        const [map, k1, k2] = makeTwoEntryCollision(true);
        map.remove(k1);
        const afterFirstTag = map.root._tag;
        const afterFirstHas = map.has(k2);

        map.remove(k2);
        const done = map.endMutation;

        return (
          afterFirstTag.assert(strictEqualTo("LeafNode")) &&
          afterFirstHas.assert(isTrue) &&
          done.root._tag.assert(strictEqualTo("EmptyNode")) &&
          done.isEmpty.assert(isTrue) &&
          done.size.assert(strictEqualTo(0)) &&
          done.get(k2).assert(isNothing) &&
          Array.from(done).length.assert(strictEqualTo(0))
        );
      });

      test("collapses owned 2-entry collision to surviving leaf and handles persistent last removal", () => {
        const [map, k1, k2] = makeTwoEntryCollision(true);
        map.remove(k1);
        const mid           = map.endMutation;
        const afterFirstTag = mid.root._tag;
        const done          = mid.remove(k2);

        return (
          afterFirstTag.assert(strictEqualTo("LeafNode")) &&
          done.root._tag.assert(strictEqualTo("EmptyNode")) &&
          done.isEmpty.assert(isTrue) &&
          done.size.assert(strictEqualTo(0)) &&
          done.get(k2).assert(isNothing) &&
          Array.from(done).length.assert(strictEqualTo(0))
        );
      });

      test("collapses nested collision in transient batch and handles subsequent persistent removal", () => {
        const cfg = customHashEq((k) => (k.id === 3 ? 1 : 0));
        const k1  = taggedKey(1, "a");
        const k2  = taggedKey(2, "b");
        const k3  = taggedKey(3, "c");

        const map = HashMap.makeWith<TaggedKey, number>(cfg).beginMutation;
        map.set(k1, 1);
        map.set(k2, 2);
        map.set(k3, 3);

        map.remove(k1);
        const mid           = map.endMutation;
        const slotAfterMid  = mid.root._tag === "IndexedNode" ? mid.root.children[0]?._tag : "not-indexed";
        const afterRemoveK2 = mid.remove(k2);
        const afterRemoveK3 = afterRemoveK2.remove(k3);

        return (
          slotAfterMid!.assert(strictEqualTo("LeafNode")) &&
          afterRemoveK2.size.assert(strictEqualTo(1)) &&
          afterRemoveK2.get(k2).assert(isNothing) &&
          afterRemoveK2.get(k3).assert(isJust(strictEqualTo(3))) &&
          afterRemoveK3.root._tag.assert(strictEqualTo("EmptyNode")) &&
          afterRemoveK3.isEmpty.assert(isTrue) &&
          afterRemoveK3.size.assert(strictEqualTo(0)) &&
          Array.from(afterRemoveK3).length.assert(strictEqualTo(0))
        );
      });
    });

    suite("unified leaf update rules and identity (R2.10, R2.11, R3)", () => {
      test("same Maybe reference retains leaf, representative key, and immutable map identity (standalone)", () => {
        const k1   = taggedKey(1, "a");
        const k2   = taggedKey(1, "b");
        const base = HashMap.makeWith<TaggedKey, number>(zeroHash).set(k1, 10);
        const root = base.root;
        const next = base.modify(k2, (v) => v);

        return (
          (next === base).assert(isTrue) &&
          (next.root === root).assert(isTrue) &&
          findEntry(next, 1)![0].tag.assert(strictEqualTo("a"))
        );
      });

      test("same Maybe reference retains leaf, representative key, and immutable map identity (collision)", () => {
        const [base, k1] = makeTwoEntryCollision(false);
        const k1Alt      = taggedKey(1, "a-alt");
        const root       = base.root;
        const next       = base.modify(k1Alt, (v) => v);

        return (
          (next === base).assert(isTrue) &&
          (next.root === root).assert(isTrue) &&
          findEntry(next, 1)![0].tag.assert(strictEqualTo("a"))
        );
      });

      test("owned leaf update retains existing representative key in place (standalone)", () => {
        const k1  = taggedKey(1, "a");
        const k2  = taggedKey(1, "b");
        const map = HashMap.makeWith<TaggedKey, number>(zeroHash).beginMutation;
        map.set(k1, 10);
        const leafBefore = map.root;
        map.set(k2, 20);
        const leafAfter = map.root;
        const done      = map.endMutation;

        return (
          (leafAfter === leafBefore).assert(isTrue) &&
          done.get(k1).assert(isJust(strictEqualTo(20))) &&
          findEntry(done, 1)![0].tag.assert(strictEqualTo("a"))
        );
      });

      test("owned leaf update retains existing representative key in place (collision)", () => {
        const [map]      = makeTwoEntryCollision(true);
        const k1Alt      = taggedKey(1, "a-alt");
        const leafBefore = map.root._tag === "CollisionNode" ? map.root.children[1] : undefined;
        map.set(k1Alt, 99);
        const leafAfter = map.root._tag === "CollisionNode" ? map.root.children[1] : undefined;
        const done      = map.endMutation;

        return (
          (leafAfter === leafBefore).assert(isTrue) &&
          done.get(k1Alt).assert(isJust(strictEqualTo(99))) &&
          findEntry(done, 1)![0].tag.assert(strictEqualTo("a"))
        );
      });

      test("unowned leaf update replaces with supplied key and preserves earlier map (standalone & collision)", () => {
        const k1    = taggedKey(1, "a");
        const k1Alt = taggedKey(1, "b");
        const sBase = HashMap.makeWith<TaggedKey, number>(zeroHash).set(k1, 10);
        const sNext = sBase.set(k1Alt, 20);

        const [cBase] = makeTwoEntryCollision(false);
        const cNext   = cBase.set(k1Alt, 99);

        return (
          sBase.get(k1).assert(isJust(strictEqualTo(10))) &&
          findEntry(sBase, 1)![0].tag.assert(strictEqualTo("a")) &&
          sNext.get(k1Alt).assert(isJust(strictEqualTo(20))) &&
          findEntry(sNext, 1)![0].tag.assert(strictEqualTo("b")) &&
          cBase.get(k1).assert(isJust(strictEqualTo(10))) &&
          findEntry(cBase, 1)![0].tag.assert(strictEqualTo("a")) &&
          cNext.get(k1Alt).assert(isJust(strictEqualTo(99))) &&
          findEntry(cNext, 1)![0].tag.assert(strictEqualTo("b"))
        );
      });

      test("shared collision leaves are not mutated through an owned collision parent", () => {
        const [base, k1, k2] = makeTwoEntryCollision(false);
        const k3             = taggedKey(3, "c");
        const k1Alt          = taggedKey(1, "a-new");

        const transient = base.beginMutation;
        transient.set(k3, 30);
        transient.set(k1Alt, 999);
        const done = transient.endMutation;

        return (
          base.size.assert(strictEqualTo(2)) &&
          base.get(k1).assert(isJust(strictEqualTo(10))) &&
          base.get(k2).assert(isJust(strictEqualTo(20))) &&
          findEntry(base, 1)![0].tag.assert(strictEqualTo("a")) &&
          done.size.assert(strictEqualTo(3)) &&
          done.get(k1Alt).assert(isJust(strictEqualTo(999))) &&
          findEntry(done, 1)![0].tag.assert(strictEqualTo("a-new")) &&
          done.get(k3).assert(isJust(strictEqualTo(30)))
        );
      });
    });

    suite("callbacks, undefined values, read agreement, and iteration order (R2.4, R2.5, R2.6)", () => {
      test("modify callback receives expected Maybe, runs once, and propagates exceptions", () => {
        const calls: Array<Maybe<number>> = [];
        const base = HashMap.makeWith<TaggedKey, number>(identityHash);
        const k1   = taggedKey(1);

        const afterInsert = base.modify(k1, (v) => {
          calls.push(v);
          return Just(42);
        });
        const afterUpdate = afterInsert.modify(k1, (v) => {
          calls.push(v);
          return Just(v.value! + 1);
        });

        let threw = false;
        try {
          afterUpdate.modify(k1, () => {
            throw new Error("boom");
          });
        } catch (e) {
          threw = e instanceof Error && e.message === "boom";
        }

        return (
          calls.length.assert(strictEqualTo(2)) &&
          calls[0]!.assert(isNothing) &&
          calls[1]!.assert(isJust(strictEqualTo(42))) &&
          afterUpdate.get(k1).assert(isJust(strictEqualTo(43))) &&
          threw.assert(isTrue)
        );
      });

      test("stores and distinguishes undefined values from absent keys", () => {
        const k1 = taggedKey(1, "a");
        const k2 = taggedKey(2, "b");

        const single = HashMap.makeWith<TaggedKey, undefined>(zeroHash).set(k1, undefined);
        const coll   = single.set(k2, undefined);
        const rem    = coll.remove(k1);

        return (
          single.size.assert(strictEqualTo(1)) &&
          single.has(k1).assert(isTrue) &&
          single.get(k1).isJust().assert(isTrue) &&
          (single.get(k1).value === undefined).assert(isTrue) &&
          coll.size.assert(strictEqualTo(2)) &&
          coll.has(k1).assert(isTrue) &&
          coll.has(k2).assert(isTrue) &&
          rem.size.assert(strictEqualTo(1)) &&
          rem.has(k1).assert(isFalse) &&
          rem.has(k2).assert(isTrue)
        );
      });

      test("preserves deterministic iteration order and read-path agreement", () => {
        const cfg = customHashEq((k) => {
          if (k.id === 10 || k.id === 11) return 1;
          return k.id;
        });
        const map = HashMap.makeWith<TaggedKey, number>(cfg)
          .set(taggedKey(2, "2"), 2)
          .set(taggedKey(10, "10"), 10)
          .set(taggedKey(11, "11"), 11)
          .set(taggedKey(0, "0"), 0);

        const iterOrder                = Array.from(map, ([k]) => k.id);
        const foldOrder: Array<number> = [];
        map.foldLeftWithIndex(undefined as void, (k) => {
          foldOrder.push(k.id);
        });

        return (
          iterOrder.assert(deepEqualTo([0, 11, 10, 2])) &&
          foldOrder.assert(deepEqualTo([0, 2, 11, 10])) &&
          [...foldOrder].sort((a, b) => a - b).assert(deepEqualTo([...iterOrder].sort((a, b) => a - b))) &&
          map.size.assert(strictEqualTo(4))
        );
      });
    });

    suite("barrel exports (R2.12)", () => {
      test("HashMap barrel does not export trie nodes or leaf adapters", () => {
        const forbidden = [
          "LeafNode",
          "CollisionNode",
          "IndexedNode",
          "ArrayNode",
          "EmptyNode",
          "_EmptyNode",
          "canEditNode",
          "isEmptyNode",
          "isLeaf",
          "mapLeafOps",
          "setLeafOps",
          "modifyNode",
        ];
        const leaked = forbidden.filter((name) => name in HashMapMod);
        return leaked.assert(deepEqualTo([] as Array<string>));
      });
    });
  });

  suite("isHashMap", () => {
    test("accepts genuine HashMap and rejects spread, own, shadowed, wrong, and primitives", () => {
      const map      = HashMap(["a", 1]);
      const shadowed = HashMap(["a", 1]);
      Object.defineProperty(shadowed, HashMapTypeId, { value: HashMapTypeId, configurable: true });
      const wrongInherited = Object.create({ [HashMapTypeId]: Symbol.for("wrong") });

      return (
        isHashMap(HashMap.empty()).assert(isTrue) &&
        isHashMap(map).assert(isTrue) &&
        isHashMap({ ...map }).assert(isFalse) &&
        isHashMap({ [HashMapTypeId]: HashMapTypeId }).assert(isFalse) &&
        isHashMap(shadowed).assert(isFalse) &&
        isHashMap(Object.create({ [HashMapTypeId]: HashMapTypeId })).assert(isTrue) &&
        isHashMap(wrongInherited).assert(isFalse) &&
        isHashMap({}).assert(isFalse) &&
        isHashMap(null).assert(isFalse) &&
        isHashMap(undefined).assert(isFalse) &&
        isHashMap(0).assert(isFalse) &&
        isHashMap("map").assert(isFalse) &&
        isHashMap(true).assert(isFalse) &&
        isHashMap(Symbol()).assert(isFalse)
      );
    });
  });
});
