import {
  BUFFER_SIZE,
  concrete,
  ConcTypeId,
  isConc,
  MAX_CONC_DEPTH,
  UPDATE_BUFFER_SIZE,
} from "@fncts/base/collection/immutable/Conc";
import vm from "node:vm";

suite("Conc", { timeout: 20_000 }, () => {
  function appended<A>(start: Conc<A>, values: Iterable<A>): Conc<A> {
    return values.toIterable.foldLeft(start, (acc, a) => acc.append(a));
  }

  function prepended<A>(end: Conc<A>, values: Iterable<A>): Conc<A> {
    let out  = end;
    const as = Array.from(values);
    for (let i = as.length - 1; i >= 0; i--) {
      out = out.prepend(as[i]!);
    }
    return out;
  }

  function throws(f: Lazy<void>): boolean {
    try {
      f();
      return false;
    } catch {
      return true;
    }
  }

  suite("constructors", () => {
    test("empty creates an empty Conc", Conc.empty<number>().assert(strictEqualTo(Conc())));

    test("call creates a Conc from arguments", Conc(1, 2, 3).assert(strictEqualTo(Conc.fromArray([1, 2, 3]))));

    test("single creates a singleton Conc", Conc.single(1).assert(strictEqualTo(Conc(1))));

    test("from creates a Conc from an Iterable", Conc.from(List(1, 2, 3)).assert(strictEqualTo(Conc(1, 2, 3))));

    test(
      "fromArray creates a Conc from an array-like value",
      Conc.fromArray([1, 2, 3]).assert(strictEqualTo(Conc(1, 2, 3))),
    );

    test(
      "fromBuffer creates a binary Conc",
      Conc.fromBuffer(new Uint8Array([1, 2, 3])).toArray.assert(deepEqualTo([1, 2, 3])),
    );

    test("range creates an inclusive numeric range", Conc.range(1, 3).assert(strictEqualTo(Conc(1, 2, 3))));

    test("makeBy fills using the index", Conc.makeBy(4, (n) => n * 2).assert(strictEqualTo(Conc(0, 2, 4, 6))));

    test("makeBy with non-positive length is empty", Conc.makeBy(0, (n) => n).assert(strictEqualTo(Conc.empty())));

    test("replicate repeats a value", Conc.replicate(3, "a").assert(strictEqualTo(Conc("a", "a", "a"))));

    test(
      "unfold builds until Nothing",
      Conc.unfold(0, (n) => (n < 3 ? Just([n, n + 1] as const) : Nothing())).assert(strictEqualTo(Conc(0, 1, 2))),
    );
  });

  suite("length / size", () => {
    test("empty size must match length", Conc.empty().size.assert(strictEqualTo(Conc.empty().length)));

    test("single size must match length", Conc.single(true).size.assert(strictEqualTo(Conc.single(true).length)));

    test("fromArray size must match length", Conc.fromArray([1, 2, 3]).size.assert(strictEqualTo(3)));

    test("from size must match length", Conc.from(List(1, 2, 3)).size.assert(strictEqualTo(3)));

    test("concatenated size must match length", () => {
      const conc = Conc.empty<number>()
        .concat(Conc.fromArray([1, 2]))
        .concat(Conc(3, 4, 5))
        .concat(Conc.single(6));
      return conc.size.assert(strictEqualTo(conc.length));
    });
  });

  suite("isEmpty / isNonEmpty", () => {
    test("empty is empty", Conc.empty<number>().isEmpty.assert(isTrue));

    test("empty is not non-empty", Conc.empty<number>().isNonEmpty.assert(isFalse));

    test("non-empty is not empty", Conc(1).isEmpty.assert(isFalse));

    test("non-empty is non-empty", Conc(1).isNonEmpty.assert(isTrue));
  });

  suite("toArray", () => {
    test("empty", Conc.empty<number>().toArray.assert(deepEqualTo([])));

    test("non-empty", Conc(1, 2, 3).toArray.assert(deepEqualTo([1, 2, 3])));

    test.io(
      "matches iteration",
      Gen.int.conc.check((as) => as.toArray.assert(deepEqualTo(Array.from(as)))),
    );
  });

  suite("toBuffer", () => {
    test(
      "returns bytes from a byte Conc",
      Conc.fromBuffer(new Uint8Array([1, 2, 3])).toBuffer.assert(deepEqualTo(new Uint8Array([1, 2, 3]))),
    );
  });

  suite("append", () => {
    test(
      "append to empty",
      Conc.empty<number>()
        .append(1)
        .assert(strictEqualTo(Conc(1))),
    );

    test(
      "append to non-empty",
      Conc(1, 2)
        .append(3)
        .assert(strictEqualTo(Conc(1, 2, 3))),
    );

    test("preserves the original Conc", () => {
      const original = Conc(1, 2);
      const actual   = original.append(3);
      return original.assert(strictEqualTo(Conc(1, 2))) && actual.assert(strictEqualTo(Conc(1, 2, 3)));
    });

    test.io("index", () => {
      const chunksWithIndex = Do((_) => {
        const p  = _(Gen.boolean);
        const as = _(Gen.int.conc);
        const bs = _(Gen.int.concN(1));
        const n  = _(Gen.intWith({ min: 0, max: as.length + bs.length - 1 }));
        return _(Gen.constant(p ? ([as, bs, n] as const) : ([bs, as, n] as const)));
      });
      return chunksWithIndex.check(([as, bs, n]) => {
        const actual   = bs.foldLeft(as, (ns, n) => ns.append(n))[n];
        const expected = as.concat(bs)[n];
        return actual.assert(strictEqualTo(expected));
      });
    });

    test.io("buffer full", () => {
      function addAll<A>(l: Conc<A>, r: Conc<A>): Conc<A> {
        return r.foldLeft(l, (acc, a) => acc.append(a));
      }
      return Gen.int.conc.zip(Gen.int.conc).check(([as, bs]) => {
        const actual   = Array.replicate(100, bs).foldLeft(as, addAll);
        const expected = Array.replicate(100, bs).foldLeft(as, (bs, as) => bs.concat(as));
        return actual.assert(strictEqualTo(expected));
      });
    });

    test.io("buffer used", { timeout: 20_000 }, () => {
      return Gen.int.conc.zip(Gen.int.conc).check(([as, bs]) => {
        const effect   = IO.succeed(bs.foldLeft(as, (acc, a) => acc.append(a)));
        const actual   = IO.allConcurrent(Iterable.replicate(100, effect));
        const expected = as.concat(bs);
        return actual.assertIO(every(strictEqualTo(expected)));
      });
    });

    test.io(
      "equals concat",
      Gen.int.conc.zip(Gen.int.conc).check(([as, bs]) => {
        const actual   = bs.foldLeft(as, (acc, n) => acc.append(n));
        const expected = as.concat(bs);
        return actual.assert(strictEqualTo(expected));
      }),
    );
  });

  suite("prepend", () => {
    test(
      "prepend to empty",
      Conc.empty<number>()
        .prepend(1)
        .assert(strictEqualTo(Conc(1))),
    );

    test(
      "prepend to non-empty",
      Conc(2, 3)
        .prepend(1)
        .assert(strictEqualTo(Conc(1, 2, 3))),
    );

    test("preserves the original Conc", () => {
      const original = Conc(2, 3);
      const actual   = original.prepend(1);
      return original.assert(strictEqualTo(Conc(2, 3))) && actual.assert(strictEqualTo(Conc(1, 2, 3)));
    });

    test.io("index", () => {
      const chunksWithIndex = Do((_) => {
        const p  = _(Gen.boolean);
        const as = _(Gen.int.conc);
        const bs = _(Gen.int.concN(1));
        const n  = _(Gen.intWith({ min: 0, max: as.length + bs.length - 1 }));
        return _(Gen.constant(p ? ([as, bs, n] as const) : ([bs, as, n] as const)));
      });
      return chunksWithIndex.check(([as, bs, n]) => {
        const actual   = as.foldRight(bs, (n, ns) => ns.prepend(n))[n];
        const expected = as.concat(bs)[n];
        return actual.assert(strictEqualTo(expected));
      });
    });

    test.io("buffer full", () => {
      function addAll<A>(l: Conc<A>, r: Conc<A>): Conc<A> {
        return l.foldRight(r, (a, acc) => acc.prepend(a));
      }
      return Gen.int.conc.zip(Gen.int.conc).check(([as, bs]) => {
        const actual   = Array.replicate(100, as).foldRight(bs, addAll);
        const expected = Array.replicate(100, as).foldRight(bs, (as, bs) => as.concat(bs));
        return actual.assert(strictEqualTo(expected));
      });
    });

    test.io(
      "buffer used",
      Gen.int.conc.zip(Gen.int.conc).check(([as, bs]) => {
        const effect   = IO.succeed(as.foldRight(bs, (n, ns) => ns.prepend(n)));
        const actual   = IO.allConcurrent(Iterable.replicate(100, effect));
        const expected = as.concat(bs);
        return actual.assertIO(every(strictEqualTo(expected)));
      }),
    );

    test.io(
      "equals concat",
      Gen.int.conc.zip(Gen.int.conc).check(([as, bs]) => {
        const actual   = as.foldRight(bs, (n, ns) => ns.prepend(n));
        const expected = as.concat(bs);
        return actual.assert(strictEqualTo(expected));
      }),
    );
  });

  suite("concat", () => {
    test(
      "empty on left",
      Conc.empty<number>()
        .concat(Conc(1, 2))
        .assert(strictEqualTo(Conc(1, 2))),
    );

    test(
      "empty on right",
      Conc(1, 2)
        .concat(Conc.empty<number>())
        .assert(strictEqualTo(Conc(1, 2))),
    );

    test(
      "non-empty Conc values",
      Conc(1, 2)
        .concat(Conc(3, 4))
        .assert(strictEqualTo(Conc(1, 2, 3, 4))),
    );

    test.io(
      "matches array concatenation",
      Gen.int.conc
        .zip(Gen.int.conc)
        .check(([as, bs]) => as.concat(bs).toArray.assert(deepEqualTo(as.toArray.concat(bs.toArray)))),
    );
  });

  suite("get / unsafeGet", () => {
    test(
      "get existing index",
      Conc(1, 2, 3)
        .get(1)
        .assert(strictEqualTo(Just(2))),
    );

    test("get missing index", Conc(1, 2, 3).get(9).assert(strictEqualTo(Nothing())));

    test("unsafeGet existing index", Conc(1, 2, 3)[1].assert(strictEqualTo(2)));

    test("unsafeGet missing index throws", throws(() => Conc(1, 2, 3)[9]).assert(isTrue));
  });

  suite("head / unsafeHead", () => {
    test("head on empty", Conc.empty<number>().head.assert(strictEqualTo(Nothing())));

    test("head on non-empty", Conc(1, 2, 3).head.assert(strictEqualTo(Just(1))));

    test("unsafeHead on non-empty", Conc(1, 2, 3).unsafeHead.assert(strictEqualTo(1)));

    test("unsafeHead on empty throws", throws(() => Conc.empty<number>().unsafeHead).assert(isTrue));
  });

  suite("last", () => {
    test("empty", Conc.empty<number>().last.assert(strictEqualTo(Nothing())));

    test("non-empty", Conc(1, 2, 3).last.assert(strictEqualTo(Just(3))));
  });

  suite("tail / unsafeTail", () => {
    test("tail on empty", Conc.empty<number>().tail.assert(strictEqualTo(Nothing())));

    test("tail on non-empty", Conc(1, 2, 3).tail.assert(strictEqualTo(Just(Conc(2, 3)))));

    test("unsafeTail on non-empty", Conc(1, 2, 3).unsafeTail.assert(strictEqualTo(Conc(2, 3))));

    test("unsafeTail on empty throws", throws(() => Conc.empty<number>().unsafeTail).assert(isTrue));
  });

  suite("init", () => {
    test("empty", Conc.empty<number>().init.assert(strictEqualTo(Nothing())));

    test("single", Conc(1).init.assert(strictEqualTo(Just(Conc.empty()))));

    test("multiple", Conc(1, 2, 3).init.assert(strictEqualTo(Just(Conc(1, 2)))));
  });

  suite("take", () => {
    test("negative", Conc(1, 2, 3).take(-1).assert(strictEqualTo(Conc.empty())));

    test("zero", Conc(1, 2, 3).take(0).assert(strictEqualTo(Conc.empty())));

    test(
      "middle",
      Conc(1, 2, 3, 4)
        .take(2)
        .assert(strictEqualTo(Conc(1, 2))),
    );

    test(
      "past end",
      Conc(1, 2, 3)
        .take(9)
        .assert(strictEqualTo(Conc(1, 2, 3))),
    );
  });

  suite("drop", () => {
    test(
      "negative",
      Conc(1, 2, 3)
        .drop(-1)
        .assert(strictEqualTo(Conc(1, 2, 3))),
    );

    test(
      "zero",
      Conc(1, 2, 3)
        .drop(0)
        .assert(strictEqualTo(Conc(1, 2, 3))),
    );

    test(
      "middle",
      Conc(1, 2, 3, 4)
        .drop(2)
        .assert(strictEqualTo(Conc(3, 4))),
    );

    test("past end", Conc(1, 2, 3).drop(9).assert(strictEqualTo(Conc.empty())));
  });

  suite("slice", () => {
    test(
      "middle",
      Conc(1, 2, 3, 4)
        .slice(1, 3)
        .assert(strictEqualTo(Conc(2, 3))),
    );

    test(
      "clamps negative start",
      Conc(1, 2, 3)
        .slice(-10, 2)
        .assert(strictEqualTo(Conc(1, 2))),
    );

    test(
      "clamps end",
      Conc(1, 2, 3)
        .slice(1, 10)
        .assert(strictEqualTo(Conc(2, 3))),
    );

    test("end before start returns empty", Conc(1, 2, 3).slice(2, 1).assert(strictEqualTo(Conc.empty())));
  });

  suite("splitAt", () => {
    test(
      "beginning",
      Conc(1, 2, 3)
        .splitAt(0)
        .assert(deepEqualTo([Conc.empty(), Conc(1, 2, 3)] as const)),
    );

    test(
      "middle",
      Conc(1, 2, 3, 4)
        .splitAt(2)
        .assert(deepEqualTo([Conc(1, 2), Conc(3, 4)] as const)),
    );

    test(
      "end",
      Conc(1, 2, 3)
        .splitAt(9)
        .assert(deepEqualTo([Conc(1, 2, 3), Conc.empty()] as const)),
    );
  });

  suite("splitWhere", () => {
    test(
      "splits before the first matching element",
      Conc(1, 2, 3, 4)
        .splitWhere((n) => n === 2)
        .assert(deepEqualTo([Conc(1), Conc(2, 3, 4)] as const)),
    );

    test(
      "no match",
      Conc(1, 2, 3)
        .splitWhere((n) => n === 9)
        .assert(deepEqualTo([Conc(1, 2, 3), Conc.empty()] as const)),
    );
  });

  suite("chunksOf", () => {
    test(
      "splits into chunks",
      Conc(1, 2, 3, 4, 5)
        .chunksOf(2)
        .assert(strictEqualTo(Conc(Conc(1, 2), Conc(3, 4), Conc(5)))),
    );
  });

  suite("dropUntil", () => {
    test(
      "drops through the matching element",
      Conc(1, 2, 3, 4)
        .dropUntil((n) => n === 3)
        .assert(strictEqualTo(Conc(4))),
    );

    test(
      "no match drops all elements",
      Conc(1, 2, 3)
        .dropUntil((n) => n === 9)
        .assert(strictEqualTo(Conc.empty())),
    );
  });

  suite("dropWhile", () => {
    test(
      "drops prefix while predicate holds",
      Conc(1, 1, 2, 3, 4)
        .dropWhile((n) => n % 2 !== 0)
        .assert(strictEqualTo(Conc(2, 3, 4))),
    );

    test(
      "empty",
      Conc.empty<number>()
        .dropWhile(() => true)
        .assert(strictEqualTo(Conc.empty())),
    );
  });

  suite("takeWhile", () => {
    test(
      "takes prefix while predicate holds",
      Conc(1, 1, 2, 3, 4)
        .takeWhile((n) => n % 2 !== 0)
        .assert(strictEqualTo(Conc(1, 1))),
    );

    test(
      "empty",
      Conc.empty<number>()
        .takeWhile(() => true)
        .assert(strictEqualTo(Conc.empty())),
    );
  });

  suite("map", () => {
    test(
      "maps values",
      Conc(1, 2, 3)
        .map((n) => n.toString())
        .assert(strictEqualTo(Conc("1", "2", "3"))),
    );

    test.io(
      "matches Array.map",
      Gen.int.conc.check((as) => {
        const actual   = as.map((n) => n.toString(10)).toArray;
        const expected = as.toArray.map((n) => n.toString(10));
        return actual.assert(deepEqualTo<ReadonlyArray<string>>(expected));
      }),
    );
  });

  suite("mapWithIndex", () => {
    test(
      "maps with indexes",
      Conc("a", "b", "c")
        .mapWithIndex((i, a) => `${i}:${a}`)
        .assert(strictEqualTo(Conc("0:a", "1:b", "2:c"))),
    );

    test(
      "maps concatenated Conc values with correct indexes",
      Conc("a")
        .concat(Conc("b", "c"))
        .mapWithIndex((i, a) => `${i}:${a}`)
        .assert(strictEqualTo(Conc("0:a", "1:b", "2:c"))),
    );
  });

  suite("mapAccum", () => {
    test(
      "maps while accumulating state",
      Conc(1, 1, 1)
        .mapAccum(0, (s, el) => [s + el, s + el])
        .assert(deepEqualTo<readonly [number, Conc<number>]>([3, Conc(1, 2, 3)])),
    );
  });

  suite("flatMap", () => {
    test(
      "flat maps values",
      Conc(1, 2, 3)
        .flatMap((n) => Conc(n + 1, n + 2))
        .assert(strictEqualTo(Conc(2, 3, 3, 4, 4, 5))),
    );

    test(
      "empty",
      Conc.empty<number>()
        .flatMap((n) => Conc(n))
        .assert(strictEqualTo(Conc.empty())),
    );
  });

  suite("flatten", () => {
    test(
      "flattens nested Conc values",
      Conc(Conc(1, 2), Conc(3), Conc.empty<number>()).flatten.assert(strictEqualTo(Conc(1, 2, 3))),
    );
  });

  suite("filter", () => {
    test(
      "filters values",
      Conc(1, 2, 3, 4)
        .filter((n) => n % 2 === 0)
        .assert(strictEqualTo(Conc(2, 4))),
    );

    test.io(
      "matches Array.filter",
      Gen.int.conc.check((as) =>
        as
          .filter((n) => n % 2 === 0)
          .toArray.assert(deepEqualTo<ReadonlyArray<number>>(as.toArray.filter((n) => n % 2 === 0))),
      ),
    );
  });

  suite("filterWithIndex", () => {
    test(
      "filters with indexes",
      Conc("a", "b", "c", "d")
        .filterWithIndex((i, _) => i % 2 === 0)
        .assert(strictEqualTo(Conc("a", "c"))),
    );
  });

  suite("filterMap", () => {
    test(
      "filters and maps values",
      Conc(1, 2, 3, 4)
        .filterMap((n) => (n % 2 === 0 ? Just(n.toString()) : Nothing()))
        .assert(strictEqualTo(Conc("2", "4"))),
    );

    test.io(
      "matches Iterable.filterMap",
      Gen.int.conc.check((as) => {
        const actual   = as.filterMap((n) => (n % 2 === 0 ? Just(n.toString()) : Nothing()));
        const expected = Conc.from(as.toIterable.filterMap((n) => (n % 2 === 0 ? Just(n.toString()) : Nothing())));
        return actual.assert(strictEqualTo(expected));
      }),
    );
  });

  suite("filterMapWithIndex", () => {
    test(
      "filters and maps with indexes",
      Conc("a", "b", "c")
        .filterMapWithIndex((i, a) => (i % 2 === 0 ? Just(`${i}:${a}`) : Nothing()))
        .assert(strictEqualTo(Conc("0:a", "2:c"))),
    );
  });

  suite("compact", () => {
    test("removes Nothing values", Conc(Just(1), Nothing<number>(), Just(3)).compact.assert(strictEqualTo(Conc(1, 3))));
  });

  suite("collectWhile", () => {
    test(
      "collects until the first Nothing",
      Conc(1, 2, 3, 4)
        .collectWhile((n) => (n < 3 ? Just(n.toString()) : Nothing()))
        .assert(strictEqualTo(Conc("1", "2"))),
    );
  });

  suite("some", () => {
    test(
      "true when an element matches",
      Conc(1, 3, 4)
        .some((n) => n % 2 === 0)
        .assert(isTrue),
    );

    test(
      "false when no element matches",
      Conc(1, 3, 5)
        .some((n) => n % 2 === 0)
        .assert(isFalse),
    );

    test.io(
      "matches Array.some",
      Gen.int.conc.check((as) =>
        as.some((n) => n % 2 === 0).assert(strictEqualTo(as.toArray.some((n) => n % 2 === 0))),
      ),
    );
  });

  suite("elem", () => {
    test("true when present", Conc(1, 2, 3).elem(2).assert(isTrue));

    test("false when absent", Conc(1, 2, 3).elem(9).assert(isFalse));
  });

  suite("find", () => {
    test(
      "found",
      Conc(1, 2, 3)
        .find((n) => n > 1)
        .assert(strictEqualTo(Just(2))),
    );

    test(
      "not found",
      Conc(1, 2, 3)
        .find((n) => n > 9)
        .assert(strictEqualTo(Nothing())),
    );
  });

  suite("foldLeft", () => {
    test(
      "folds left",
      Conc(1, 2, 3)
        .foldLeft(0, (acc, n) => acc + n)
        .assert(strictEqualTo(6)),
    );

    test.io(
      "matches Iterable.foldLeft",
      Gen.intWith()
        .conc()
        .check((as) => {
          const actual   = as.foldLeft(0, (acc, n) => acc + n);
          const expected = as.toIterable.foldLeft(0, (acc, n) => acc + n);
          return actual.assert(strictEqualTo(expected));
        }),
    );
  });

  suite("foldLeftWithIndex", () => {
    test(
      "folds left with indexes",
      Conc(1, 2, 3)
        .foldLeftWithIndex("", (i, acc, n) => acc + `${i}:${n};`)
        .assert(strictEqualTo("0:1;1:2;2:3;")),
    );
  });

  suite("foldLeftWhile", () => {
    test(
      "stops before folding when predicate fails",
      Conc(1, 2, 3, 4)
        .foldLeftWhile(
          0,
          (b) => b < 5,
          (b, a) => b + a,
        )
        .assert(strictEqualTo(6)),
    );
  });

  suite("foldRight", () => {
    test("folds right", () => {
      const chunk  = Conc("a").concat(Conc("b")).concat(Conc("c"));
      const actual = chunk.foldRight("d", (s, acc) => s + acc);
      return actual.assert(strictEqualTo("abcd"));
    });
  });

  suite("foldRightWithIndex", () => {
    test(
      "folds right with indexes",
      Conc("a", "b", "c")
        .foldRightWithIndex("", (i, a, acc) => `${i}:${a};` + acc)
        .assert(strictEqualTo("0:a;1:b;2:c;")),
    );
  });

  suite("foldMap", () => {
    test(
      "fold maps",
      Conc("a", "bb", "ccc")
        .foldMap((s) => s.length, Number.MonoidSum)
        .assert(strictEqualTo(6)),
    );
  });

  suite("forEach", () => {
    test("visits all elements", () => {
      const visited: Array<number> = [];
      Conc(1, 2, 3).forEach((n) => visited.push(n));
      return visited.assert(deepEqualTo([1, 2, 3]));
    });
  });

  suite("forEachWithIndex", () => {
    test("visits all elements with indexes", () => {
      const visited: Array<string> = [];
      Conc("a", "b", "c").forEachWithIndex((i, a) => visited.push(`${i}:${a}`));
      return visited.assert(deepEqualTo(["0:a", "1:b", "2:c"]));
    });
  });

  suite("join", () => {
    test("empty", Conc.empty<string>().join(",").assert(strictEqualTo("")));

    test("non-empty", Conc("a", "b", "c").join(",").assert(strictEqualTo("a,b,c")));
  });

  suite("reverse", () => {
    test("iterates in reverse", Array.from(Conc(1, 2, 3).reverse).assert(deepEqualTo([3, 2, 1])));
  });

  suite("updateAt / unsafeUpdateAt", () => {
    test(
      "updateAt updates an existing index",
      Conc(1, 2, 3)
        .updateAt(1, 9)
        .assert(strictEqualTo(Just(Conc(1, 9, 3)))),
    );

    test(
      "updateAt returns Nothing for a negative index",
      Conc(1, 2, 3).updateAt(-1, 9).assert(strictEqualTo(Nothing())),
    );

    test(
      "updateAt returns Nothing for an index past the end",
      Conc(1, 2, 3).updateAt(9, 9).assert(strictEqualTo(Nothing())),
    );

    test(
      "unsafeUpdateAt updates an existing index",
      Conc(1, 2, 3)
        .unsafeUpdateAt(1, 9)
        .assert(strictEqualTo(Conc(1, 9, 3))),
    );

    test("unsafeUpdateAt missing index throws", throws(() => Conc(1, 2, 3).unsafeUpdateAt(9, 9)).assert(isTrue));

    test(
      "later updates win",
      Conc(1, 2, 3)
        .unsafeUpdateAt(1, 9)
        .unsafeUpdateAt(1, 8)
        .assert(strictEqualTo(Conc(1, 8, 3))),
    );
  });

  suite("zip", () => {
    test(
      "zips to shortest length",
      Conc(1, 2, 3)
        .zip(Conc("a", "b"))
        .toArray.assert(
          deepEqualTo([
            [1, "a"],
            [2, "b"],
          ]),
        ),
    );

    test("empty when either side is empty", Conc.empty<number>().zip(Conc("a")).assert(strictEqualTo(Conc.empty())));
  });

  suite("zipWith", () => {
    test(
      "zips with a function",
      Conc(1, 2, 3)
        .zipWith(Conc(4, 5), (a, b) => a + b)
        .assert(strictEqualTo(Conc(5, 7))),
    );
  });

  suite("zipWithIndex", () => {
    test(
      "zips values with indexes",
      Conc("a", "b", "c").zipWithIndex.toArray.assert(
        deepEqualTo([
          ["a", 0],
          ["b", 1],
          ["c", 2],
        ]),
      ),
    );
  });

  suite("zipWithIndexOffset", () => {
    test(
      "zips values with offset indexes",
      Conc("a", "b", "c")
        .zipWithIndexOffset(2)
        .toArray.assert(
          deepEqualTo([
            ["a", 2],
            ["b", 3],
            ["c", 4],
          ]),
        ),
    );
  });

  suite("align", () => {
    test(
      "aligns both sides",
      Conc(1, 2)
        .align(Conc("a", "b", "c"))
        .toArray.assert(deepEqualTo([These.both(1, "a"), These.both(2, "b"), These.right("c")])),
    );
  });

  suite("alignWith", () => {
    test(
      "aligns and maps",
      Conc(1, 2, 3)
        .alignWith(Conc("a"), (these) =>
          these.match(
            (n) => `left:${n}`,
            (s) => `right:${s}`,
            (n, s) => `both:${n}:${s}`,
          ),
        )
        .assert(strictEqualTo(Conc("both:1:a", "left:2", "left:3"))),
    );
  });

  suite("partition", () => {
    test(
      "partitions values",
      Conc(1, 2, 3, 4)
        .partition((n) => n % 2 === 0)
        .assert(deepEqualTo([Conc(1, 3), Conc(2, 4)] as const)),
    );
  });

  suite("partitionWithIndex", () => {
    test(
      "partitions with indexes",
      Conc("a", "b", "c", "d")
        .partitionWithIndex((i, _) => i % 2 === 0)
        .assert(deepEqualTo([Conc("b", "d"), Conc("a", "c")] as const)),
    );
  });

  suite("partitionMap", () => {
    test(
      "partitions mapped Either values",
      Conc(1, 2, 3, 4)
        .partitionMap((n) => (n % 2 === 0 ? Either.right(n.toString()) : Either.left(n)))
        .assert(deepEqualTo([Conc(1, 3), Conc("2", "4")] as const)),
    );
  });

  suite("partitionMapWithIndex", () => {
    test(
      "partitions mapped Either values with indexes",
      Conc("a", "b", "c")
        .partitionMapWithIndex((i, a) => (i % 2 === 0 ? Either.right(`${i}:${a}`) : Either.left(`${i}:${a}`)))
        .assert(deepEqualTo([Conc("1:b"), Conc("0:a", "2:c")] as const)),
    );
  });

  suite("separate", () => {
    test(
      "separates Either values",
      Conc(Either.left("e1"), Either.right(1), Either.left("e2"), Either.right(2)).separate.assert(
        deepEqualTo([Conc("e1", "e2"), Conc(1, 2)] as const),
      ),
    );
  });

  suite("traverse", () => {
    test(
      "succeeds when all effects succeed",
      Conc(1, 2, 3)
        .traverse((n) => Just(n * 2))
        .assert(strictEqualTo(Just(Conc(2, 4, 6)))),
    );

    test(
      "fails when any effect fails",
      Conc(1, 2, 3)
        .traverse((n) => (n === 2 ? Nothing() : Just(n)))
        .assert(strictEqualTo(Nothing())),
    );
  });

  suite("traverseWithIndex", () => {
    test(
      "traverses with indexes",
      Conc(1, 2, 3)
        .traverseWithIndex((i, n) => Just(i + n))
        .assert(strictEqualTo(Just(Conc(1, 3, 5)))),
    );
  });

  suite("corresponds", () => {
    test(
      "true when lengths and elements correspond",
      Conc(1, 2, 3)
        .corresponds(Conc(2, 4, 6), (a, b) => b === a * 2)
        .assert(isTrue),
    );

    test(
      "false when lengths differ",
      Conc(1, 2)
        .corresponds(Conc(2, 4, 6), (a, b) => b === a * 2)
        .assert(isFalse),
    );

    test(
      "false when an element does not correspond",
      Conc(1, 2, 3)
        .corresponds(Conc(2, 5, 6), (a, b) => b === a * 2)
        .assert(isFalse),
    );
  });

  suite("is", () => {
    test("true for Conc", Conc.is(Conc(1, 2, 3)).assert(isTrue));

    test("false for non-Conc", Conc.is([1, 2, 3]).assert(isFalse));
  });

  suite("large and mixed representations", () => {
    test(
      "many appends match array order",
      appended(Conc.empty<number>(), Array.range(0, 200)).toArray.assert(deepEqualTo(Array.range(0, 200))),
    );

    test(
      "many prepends match array order",
      prepended(Conc.empty<number>(), Array.range(0, 200)).toArray.assert(deepEqualTo(Array.range(0, 200))),
    );

    test("nested concatenations preserve order", () => {
      const actual = Array.range(0, 50).foldLeft(Conc.empty<number>(), (acc, n) => acc.concat(Conc(n)));
      return actual.toArray.assert(deepEqualTo(Array.range(0, 50)));
    });

    test(
      "append can transition from binary to non-binary",
      Conc.fromBuffer(new Uint8Array([1, 2]))
        .append("x")
        .toArray.assert(deepEqualTo([1, 2, "x"])),
    );

    test(
      "append buffer can transition from binary to non-binary",
      Conc.fromBuffer(new Uint8Array([1]))
        .append(2)
        .append("x")
        .toArray.assert(deepEqualTo([1, 2, "x"])),
    );

    test(
      "prepend can transition from binary to non-binary",
      Conc.fromBuffer(new Uint8Array([1, 2]))
        .prepend("x")
        .toArray.assert(deepEqualTo(["x", 1, 2])),
    );

    test(
      "prepend buffer can transition from binary to non-binary",
      Conc.fromBuffer(new Uint8Array([2]))
        .prepend(1)
        .prepend("x")
        .toArray.assert(deepEqualTo(["x", 1, 2])),
    );
  });

  suite("correctness regressions", () => {
    function makeOversizedNonByte(): Conc<number> {
      let c: Conc<number> = Conc(0, 1, 2, 3);
      for (let i = 0; i < 30; i++) {
        c = c.concat(c);
      }
      return c;
    }

    function catchError(f: Lazy<void>): unknown {
      try {
        f();
        return undefined;
      } catch (e) {
        return e;
      }
    }

    function makeAllRepresentations(): ReadonlyArray<readonly [string, Conc<any>, ReadonlyArray<any>]> {
      const chunk     = Conc(0, 1, 2, 3);
      const byteChunk = Conc.fromBuffer(new Uint8Array([1, 2, 3, 4]));
      const single    = Conc.single(42);
      const empty     = Conc.empty<number>();
      const concat    = Conc(0, 1).concat(Conc(2, 3));
      const appendN   = Conc(0, 1).append(2).append(3);
      const prependN  = Conc(2, 3).prepend(1).prepend(0);
      const update    = Conc(0, 1, 2, 3).unsafeUpdateAt(1, 10).unsafeUpdateAt(3, 30);
      const slice     = concat.slice(1, 3);
      return [
        ["Empty", empty, []],
        ["Singleton", single, [42]],
        ["Chunk", chunk, [0, 1, 2, 3]],
        ["ByteChunk", byteChunk, [1, 2, 3, 4]],
        ["Concat", concat, [0, 1, 2, 3]],
        ["AppendN", appendN, [0, 1, 2, 3]],
        ["PrependN", prependN, [0, 1, 2, 3]],
        ["Update", update, [0, 10, 2, 30]],
        ["Slice", slice, [1, 2]],
      ];
    }

    suite("branching and buffer ownership", () => {
      test("append branches preserve parent and siblings including cached materialization", () => {
        const parent = Conc.fromArray([0, 1, 2]).append(3);
        const cached = parent.toArray;
        const b1     = parent.append(4);
        const b2     = parent.append(5);
        const b1a    = b1.append(6);
        return (
          cached.assert(deepEqualTo([0, 1, 2, 3])) &&
          parent.toArray.assert(deepEqualTo([0, 1, 2, 3])) &&
          parent.length.assert(strictEqualTo(4)) &&
          b1.toArray.assert(deepEqualTo([0, 1, 2, 3, 4])) &&
          b1.length.assert(strictEqualTo(5)) &&
          b2.toArray.assert(deepEqualTo([0, 1, 2, 3, 5])) &&
          b2.length.assert(strictEqualTo(5)) &&
          b1a.toArray.assert(deepEqualTo([0, 1, 2, 3, 4, 6]))
        );
      });

      test("append byte-to-array conversion does not claim shared counter", () => {
        const parent: Conc<number | string> = Conc.fromBuffer(new Uint8Array([1])).append(2);
        const nonByte   = parent.append("x");
        const stillByte = parent.append(3);
        const moreByte  = stillByte.append(4);
        return (
          parent.toArray.assert(deepEqualTo([1, 2])) &&
          nonByte.toArray.assert(deepEqualTo([1, 2, "x"])) &&
          stillByte.toArray.assert(deepEqualTo([1, 2, 3])) &&
          moreByte.toArray.assert(deepEqualTo([1, 2, 3, 4]))
        );
      });

      test("append boundaries 63/64/65 with branching", () => {
        const base63 = appended(Conc.empty<number>(), Array.range(0, BUFFER_SIZE - 1));
        const b63a   = base63.append(100);
        const b63b   = base63.append(200);
        const b64a   = b63a.append(101);
        const b64b   = b63a.append(201);
        const b65a   = b64a.append(102);
        const b65b   = b64a.append(202);
        const exp63  = Array.range(0, BUFFER_SIZE - 1);
        return (
          base63.toArray.assert(deepEqualTo(exp63)) &&
          b63a.toArray.assert(deepEqualTo([...exp63, 100])) &&
          b63b.toArray.assert(deepEqualTo([...exp63, 200])) &&
          b64a.toArray.assert(deepEqualTo([...exp63, 100, 101])) &&
          b64b.toArray.assert(deepEqualTo([...exp63, 100, 201])) &&
          b65a.toArray.assert(deepEqualTo([...exp63, 100, 101, 102])) &&
          b65b.toArray.assert(deepEqualTo([...exp63, 100, 101, 202]))
        );
      });

      test("prepend branches preserve parent and siblings including cached materialization", () => {
        const parent = Conc.fromArray([4, 5, 6]).prepend(3);
        const cached = parent.toArray;
        const b1     = parent.prepend(2);
        const b2     = parent.prepend(1);
        const b1a    = b1.prepend(0);
        return (
          cached.assert(deepEqualTo([3, 4, 5, 6])) &&
          parent.toArray.assert(deepEqualTo([3, 4, 5, 6])) &&
          parent.length.assert(strictEqualTo(4)) &&
          b1.toArray.assert(deepEqualTo([2, 3, 4, 5, 6])) &&
          b1.length.assert(strictEqualTo(5)) &&
          b2.toArray.assert(deepEqualTo([1, 3, 4, 5, 6])) &&
          b2.length.assert(strictEqualTo(5)) &&
          b1a.toArray.assert(deepEqualTo([0, 2, 3, 4, 5, 6]))
        );
      });

      test("prepend byte-to-array conversion does not claim shared counter", () => {
        const parent: Conc<number | string> = Conc.fromBuffer(new Uint8Array([3])).prepend(2);
        const nonByte   = parent.prepend("x");
        const stillByte = parent.prepend(1);
        const moreByte  = stillByte.prepend(0);
        return (
          parent.toArray.assert(deepEqualTo([2, 3])) &&
          nonByte.toArray.assert(deepEqualTo(["x", 2, 3])) &&
          stillByte.toArray.assert(deepEqualTo([1, 2, 3])) &&
          moreByte.toArray.assert(deepEqualTo([0, 1, 2, 3]))
        );
      });

      test("prepend boundaries 63/64/65 with branching", () => {
        const base63 = prepended(Conc.empty<number>(), Array.range(10, 10 + BUFFER_SIZE - 1));
        const b63a   = base63.prepend(9);
        const b63b   = base63.prepend(8);
        const b64a   = b63a.prepend(7);
        const b64b   = b63a.prepend(6);
        const b65a   = b64a.prepend(5);
        const b65b   = b64a.prepend(4);
        const exp63  = Array.range(10, 10 + BUFFER_SIZE - 1);
        return (
          base63.toArray.assert(deepEqualTo(exp63)) &&
          b63a.toArray.assert(deepEqualTo([9, ...exp63])) &&
          b63b.toArray.assert(deepEqualTo([8, ...exp63])) &&
          b64a.toArray.assert(deepEqualTo([7, 9, ...exp63])) &&
          b64b.toArray.assert(deepEqualTo([6, 9, ...exp63])) &&
          b65a.toArray.assert(deepEqualTo([5, 7, 9, ...exp63])) &&
          b65b.toArray.assert(deepEqualTo([4, 7, 9, ...exp63]))
        );
      });

      test("update branches preserve parent, siblings, and cached materialization", () => {
        const orig   = Conc(0, 1, 2, 3);
        const parent = orig.unsafeUpdateAt(0, 10);
        const cached = parent.toArray;
        const b1     = parent.unsafeUpdateAt(1, 20);
        const b2     = parent.unsafeUpdateAt(2, 30);
        return (
          cached.assert(deepEqualTo([10, 1, 2, 3])) &&
          orig.toArray.assert(deepEqualTo([0, 1, 2, 3])) &&
          parent.toArray.assert(deepEqualTo([10, 1, 2, 3])) &&
          parent[1].assert(strictEqualTo(1)) &&
          b1.toArray.assert(deepEqualTo([10, 20, 2, 3])) &&
          b1[2].assert(strictEqualTo(2)) &&
          b2.toArray.assert(deepEqualTo([10, 1, 30, 3])) &&
          b2[1].assert(strictEqualTo(1))
        );
      });

      test("update byte-to-array conversion isolates both buffers without claiming shared counter", () => {
        const orig = Conc.fromBuffer(new Uint8Array([0, 1, 2, 3]));
        const parent: Conc<number | string> = orig.unsafeUpdateAt(0, 10);
        const nonByte   = parent.unsafeUpdateAt(1, "x");
        const stillByte = parent.unsafeUpdateAt(2, 20);
        const moreByte  = stillByte.unsafeUpdateAt(3, 30);
        return (
          orig.toArray.assert(deepEqualTo([0, 1, 2, 3])) &&
          parent.toArray.assert(deepEqualTo([10, 1, 2, 3])) &&
          nonByte.toArray.assert(deepEqualTo([10, "x", 2, 3])) &&
          stillByte.toArray.assert(deepEqualTo([10, 1, 20, 3])) &&
          moreByte.toArray.assert(deepEqualTo([10, 1, 20, 30]))
        );
      });

      test("update ordinary rollover preserves all pending updates at 255/256/257", () => {
        const base = Array.range(0, 300);
        let c      = Conc.from(base);
        const exp  = [...base];
        for (let i = 0; i < UPDATE_BUFFER_SIZE - 1; i++) {
          c      = c.unsafeUpdateAt(i, 1000 + i);
          exp[i] = 1000 + i;
        }
        const c255    = c;
        const exp255  = [...exp];
        const c256    = c255.unsafeUpdateAt(0, 9999);
        const exp256  = [...exp255];
        exp256[0]     = 9999;
        const c257a   = c256.unsafeUpdateAt(260, 2001);
        const exp257a = [...exp256];
        exp257a[260]  = 2001;
        const c257b   = c256.unsafeUpdateAt(261, 2002);
        const exp257b = [...exp256];
        exp257b[261]  = 2002;
        return (
          c255.toArray.assert(deepEqualTo(exp255)) &&
          c256.toArray.assert(deepEqualTo(exp256)) &&
          c257a.toArray.assert(deepEqualTo(exp257a)) &&
          c257b.toArray.assert(deepEqualTo(exp257b))
        );
      });

      test("update branches on oversized (2^32) collection without materializing", () => {
        const orig   = makeOversizedNonByte();
        const parent = orig.unsafeUpdateAt(0, 10);
        const b1     = parent.unsafeUpdateAt(1, 20);
        const b2     = parent.unsafeUpdateAt(2, 30);
        const last   = orig.length - 1;
        return (
          orig.length.assert(strictEqualTo(2 ** 32)) &&
          orig[0].assert(strictEqualTo(0)) &&
          parent[0].assert(strictEqualTo(10)) &&
          parent[1].assert(strictEqualTo(1)) &&
          parent[2].assert(strictEqualTo(2)) &&
          parent[last].assert(strictEqualTo(3)) &&
          b1[0].assert(strictEqualTo(10)) &&
          b1[1].assert(strictEqualTo(20)) &&
          b1[2].assert(strictEqualTo(2)) &&
          b1[last].assert(strictEqualTo(3)) &&
          b2[0].assert(strictEqualTo(10)) &&
          b2[1].assert(strictEqualTo(1)) &&
          b2[2].assert(strictEqualTo(30)) &&
          b2[last].assert(strictEqualTo(3))
        );
      });

      test("update rollover on oversized (2^32) collection throws RangeError via unsafeUpdateAt and updateAt", () => {
        const orig = makeOversizedNonByte();
        let c      = orig;
        // Include duplicate-index updates so rollover counts entries, not unique indices.
        for (let i = 0; i < UPDATE_BUFFER_SIZE - 1; i++) {
          c = c.unsafeUpdateAt(i % 4, 100 + i);
        }
        const c255       = c;
        const fullA      = c255.unsafeUpdateAt(3, 100 + UPDATE_BUFFER_SIZE - 1);
        const fullB      = c255.unsafeUpdateAt(3, 200 + UPDATE_BUFFER_SIZE - 1);
        const unsafeErrA = catchError(() => fullA.unsafeUpdateAt(0, 999));
        const safeErrA   = catchError(() => fullA.updateAt(0, 999));
        const unsafeErrB = catchError(() => fullB.unsafeUpdateAt(0, 999));
        const safeErrB   = catchError(() => fullB.updateAt(0, 999));
        return (
          (unsafeErrA instanceof RangeError).assert(isTrue) &&
          (safeErrA instanceof RangeError).assert(isTrue) &&
          (unsafeErrB instanceof RangeError).assert(isTrue) &&
          (safeErrB instanceof RangeError).assert(isTrue) &&
          c255[3].assert(strictEqualTo(100 + UPDATE_BUFFER_SIZE - 5)) &&
          fullA[0].assert(strictEqualTo(100 + UPDATE_BUFFER_SIZE - 4)) &&
          fullA[1].assert(strictEqualTo(100 + UPDATE_BUFFER_SIZE - 3)) &&
          fullA[2].assert(strictEqualTo(100 + UPDATE_BUFFER_SIZE - 2)) &&
          fullA[3].assert(strictEqualTo(100 + UPDATE_BUFFER_SIZE - 1)) &&
          fullB[3].assert(strictEqualTo(200 + UPDATE_BUFFER_SIZE - 1)) &&
          orig[0].assert(strictEqualTo(0))
        );
      });
    });

    suite("update semantics", () => {
      test("preserves null and undefined updates", () => {
        const c: Conc<number | null | undefined> = Conc<number | null | undefined>(1, 2, 3)
          .unsafeUpdateAt(0, null)
          .unsafeUpdateAt(1, undefined);
        return (
          c.get(0).assert(strictEqualTo(Just(null))) &&
          c.get(1).assert(strictEqualTo(Just(undefined))) &&
          c.get(2).assert(strictEqualTo(Just(3))) &&
          c.toArray.assert(deepEqualTo([null, undefined, 3]))
        );
      });

      test("Update.copyToArray honors destination offset", () => {
        const updated = Conc(1, 2, 3).unsafeUpdateAt(0, 10).unsafeUpdateAt(2, 30);
        const joined  = Conc(100, 200).concat(updated).concat(Conc(300));
        return joined.toArray.assert(deepEqualTo([100, 200, 10, 2, 30, 300]));
      });

      test("concrete narrows Update", () => {
        const c = Conc(1, 2, 3).unsafeUpdateAt(1, 9);
        concrete(c);
        return c._tag.assert(strictEqualTo("Update"));
      });
    });

    suite("concat balancing and depth guard", () => {
      test("concat preserves order across non-Concat wrappers", () => {
        const a   = Conc(0, 1).append(2);
        const p   = Conc(4, 5).prepend(3);
        const u   = Conc(6, 7, 8).unsafeUpdateAt(1, 70);
        const s   = Conc(9, 10, 11, 12).slice(1, 3);
        const res = a.concat(p).concat(u).concat(s);
        return res.toArray.assert(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 70, 8, 10, 11]));
      });

      test("base append on non-append Conc at MAX_CONC_DEPTH materializes and stays below MAX_CONC_DEPTH", () => {
        let deep = Conc(1, 2, 3);
        for (let i = 0; i < MAX_CONC_DEPTH; i++) {
          deep = deep.slice(0, 3);
        }
        concrete(deep);
        const depthBefore = deep.depth;
        const result      = (deep as Conc<number>).append(4);
        concrete(result);
        return (
          depthBefore.assert(strictEqualTo(MAX_CONC_DEPTH)) &&
          (result.depth < MAX_CONC_DEPTH).assert(isTrue) &&
          (result as Conc<number>).toArray.assert(deepEqualTo([1, 2, 3, 4]))
        );
      });

      test("append and prepend at MAX_CONC_DEPTH on oversized collection reduce depth without crashing", () => {
        let c: Conc<number> = Conc.single(1);
        for (let i = 0; i < 32; i++) {
          c = c.concat(c);
        }
        for (let i = 0; i < 224; i++) {
          c = i % 2 === 0 ? c.append(1000 + i) : c.prepend(2000 + i);
        }
        concrete(c);
        const depthBefore = c.depth;
        const lenBefore   = c.length;
        const appended    = (c as Conc<number>).append(9999);
        concrete(appended);
        const prependedSameBuffer = (c as Conc<number>).prepend(-9999);
        concrete(prependedSameBuffer);

        // Reverse alternation so it naturally ends in an AppendN at MAX_CONC_DEPTH.
        let cEndingAppend: Conc<number> = Conc.single(1);
        for (let i = 0; i < 32; i++) {
          cEndingAppend = cEndingAppend.concat(cEndingAppend);
        }
        for (let i = 0; i < 224; i++) {
          cEndingAppend = i % 2 === 0 ? cEndingAppend.prepend(2000 + i) : cEndingAppend.append(1000 + i);
        }
        concrete(cEndingAppend);
        const appendTagBefore   = cEndingAppend._tag;
        const appendDepthBefore = cEndingAppend.depth;
        const prependedWrap     = (cEndingAppend as Conc<number>).prepend(-5555);
        concrete(prependedWrap);
        return (
          depthBefore.assert(strictEqualTo(MAX_CONC_DEPTH)) &&
          lenBefore.assert(strictEqualTo(2 ** 32 + 224)) &&
          (appended.depth < MAX_CONC_DEPTH).assert(isTrue) &&
          appended.length.assert(strictEqualTo(2 ** 32 + 225)) &&
          (appended as Conc<number>)[0].assert(strictEqualTo(2223)) &&
          (appended as Conc<number>)[112].assert(strictEqualTo(1)) &&
          (appended as Conc<number>)[112 + 2 ** 32 + 111].assert(strictEqualTo(1222)) &&
          (appended as Conc<number>)[appended.length - 1].assert(strictEqualTo(9999)) &&
          (prependedSameBuffer.depth <= MAX_CONC_DEPTH).assert(isTrue) &&
          prependedSameBuffer.length.assert(strictEqualTo(2 ** 32 + 225)) &&
          (prependedSameBuffer as Conc<number>)[0].assert(strictEqualTo(-9999)) &&
          (prependedSameBuffer as Conc<number>)[1].assert(strictEqualTo(2223)) &&
          (prependedSameBuffer as Conc<number>)[prependedSameBuffer.length - 1].assert(strictEqualTo(1222)) &&
          appendTagBefore.assert(strictEqualTo("AppendN")) &&
          appendDepthBefore.assert(strictEqualTo(MAX_CONC_DEPTH)) &&
          (prependedWrap.depth < MAX_CONC_DEPTH).assert(isTrue) &&
          (prependedWrap as Conc<number>)[0].assert(strictEqualTo(-5555)) &&
          (prependedWrap as Conc<number>)[1].assert(strictEqualTo(2222)) &&
          (prependedWrap as Conc<number>)[prependedWrap.length - 1].assert(strictEqualTo(1223))
        );
      });

      test("alternating slice and update on oversized collection stays bounded by MAX_CONC_DEPTH", () => {
        let c: Conc<number> = makeOversizedNonByte().concat(makeOversizedNonByte());
        let maxDepth        = 0;
        let sawCompaction   = false;
        let stayedOversized = c.length > 2 ** 32 - 1;
        let prevDepth       = 0;
        for (let i = 0; i < 260; i++) {
          c = i % 2 === 0 ? c.unsafeUpdateAt(i, 5000 + i) : c.slice(0, c.length - 1);
          if (c.length <= 2 ** 32 - 1) {
            stayedOversized = false;
          }
          concrete(c);
          if (c.depth > maxDepth) {
            maxDepth = c.depth;
          }
          if (c.depth < prevDepth) {
            sawCompaction = true;
          }
          prevDepth = c.depth;
        }
        return (
          stayedOversized.assert(isTrue) &&
          sawCompaction.assert(isTrue) &&
          (maxDepth <= MAX_CONC_DEPTH).assert(isTrue) &&
          c.length.assert(strictEqualTo(2 ** 33 - 130)) &&
          c[0].assert(strictEqualTo(5000)) &&
          c[258].assert(strictEqualTo(5258)) &&
          c[259].assert(strictEqualTo(3))
        );
      });

      test("append on oversized concat of shared deep children does not materialize child trees", () => {
        let deepHalf: Conc<number> = Conc.single(1);
        for (let i = 0; i < 31; i++) {
          deepHalf = deepHalf.concat(deepHalf);
        }
        for (let i = 0; i < 224; i++) {
          deepHalf = i % 2 === 0 ? deepHalf.append(1000 + i) : deepHalf.prepend(2000 + i);
        }
        const oversized = deepHalf.concat(deepHalf);
        concrete(oversized);
        const depthBefore = oversized.depth;
        const appended    = (oversized as Conc<number>).append(9999);
        concrete(appended);
        const halfLen = 2 ** 31 + 224;
        return (
          (depthBefore >= MAX_CONC_DEPTH).assert(isTrue) &&
          (appended.depth < MAX_CONC_DEPTH).assert(isTrue) &&
          appended.length.assert(strictEqualTo(2 ** 32 + 449)) &&
          (appended as Conc<number>)[0].assert(strictEqualTo(2223)) &&
          (appended as Conc<number>)[halfLen - 1].assert(strictEqualTo(1222)) &&
          (appended as Conc<number>)[halfLen].assert(strictEqualTo(2223)) &&
          (appended as Conc<number>)[appended.length - 2].assert(strictEqualTo(1222)) &&
          (appended as Conc<number>)[appended.length - 1].assert(strictEqualTo(9999))
        );
      });
    });

    suite("fromArray byte storage", () => {
      test("borrows Uint8Array and accepts Node Buffer as ByteChunk", () => {
        const bytes = new Uint8Array([1, 2, 3]);
        const c     = Conc.fromArray(bytes);
        bytes[1]    = 99;
        concrete(c);
        const buf = Conc.fromArray(Buffer.from([4, 5, 6]));
        concrete(buf);
        return (
          c._tag.assert(strictEqualTo("ByteChunk")) &&
          (c as Conc<number>)[1].assert(strictEqualTo(99)) &&
          buf._tag.assert(strictEqualTo("ByteChunk")) &&
          (buf as Conc<number>).toArray.assert(deepEqualTo([4, 5, 6]))
        );
      });

      test("borrows cross-context Uint8Array and copies cross-context non-byte typed arrays", () => {
        const crossBytes = vm.runInNewContext("new Uint8Array([1, 2, 3])") as Uint8Array;
        const cBytes     = Conc.fromArray(crossBytes);
        crossBytes[1]    = 77;
        concrete(cBytes);
        const crossU16 = vm.runInNewContext("new Uint16Array([300, 65535])") as Uint16Array;
        const cU16     = Conc.fromArray(crossU16);
        concrete(cU16);
        return (
          cBytes._tag.assert(strictEqualTo("ByteChunk")) &&
          (cBytes as Conc<number>)[1].assert(strictEqualTo(77)) &&
          cU16._tag.assert(strictEqualTo("Chunk")) &&
          (cU16 as Conc<number>).toArray.assert(deepEqualTo([300, 65535]))
        );
      });

      test("copies non-byte typed arrays into Chunk without precision loss", () => {
        const u16 = Conc.fromArray(new Uint16Array([300, 65535]));
        const i32 = Conc.fromArray(new Int32Array([-1, 100000]));
        const f64 = Conc.fromArray(new Float64Array([1.5, -2.25]));
        concrete(u16);
        concrete(i32);
        concrete(f64);
        return (
          u16._tag.assert(strictEqualTo("Chunk")) &&
          (u16 as Conc<number>).toArray.assert(deepEqualTo([300, 65535])) &&
          i32._tag.assert(strictEqualTo("Chunk")) &&
          (i32 as Conc<number>).toArray.assert(deepEqualTo([-1, 100000])) &&
          f64._tag.assert(strictEqualTo("Chunk")) &&
          (f64 as Conc<number>).toArray.assert(deepEqualTo([1.5, -2.25]))
        );
      });

      test("copies non-byte typed arrays with spoofed Symbol.toStringTag into Chunk", () => {
        const spoofed = new Uint16Array([500]);
        Object.defineProperty(spoofed, Symbol.toStringTag, { value: "Uint8Array" });
        const c = Conc.fromArray(spoofed);
        concrete(c);
        return (
          c._tag.assert(strictEqualTo("Chunk")) && (c as Conc<number>).append(1).toArray.assert(deepEqualTo([500, 1]))
        );
      });

      test("empty typed arrays return empty Conc", () => {
        return (
          Conc.fromArray(new Uint8Array([])).isEmpty.assert(isTrue) &&
          Conc.fromArray(new Uint16Array([])).isEmpty.assert(isTrue)
        );
      });
    });

    suite("mapWithIndex", () => {
      test("empty does not invoke callback", () => {
        let calls = 0;
        const out = Conc.empty<number>().mapWithIndex(() => ++calls);
        return out.isEmpty.assert(isTrue) && calls.assert(strictEqualTo(0));
      });

      test("matches arrays and callback indices across all representations", () => {
        const reps = makeAllRepresentations();
        return reps
          .every(([_, conc, expected]) => {
            const indices: number[] = [];
            const actual            = conc.mapWithIndex((i, a) => {
              indices.push(i);
              return `${i}:${String(a)}`;
            }).toArray;
            const expIndices = expected.map((__, i) => i);
            const expValues  = expected.map((a, i) => `${i}:${String(a)}`);
            return (
              JSON.stringify(indices) === JSON.stringify(expIndices) &&
              JSON.stringify(actual) === JSON.stringify(expValues)
            );
          })
          .assert(isTrue);
      });

      test("preserves indices across nested AppendN inside Concat", () => {
        const conc = Conc(1)
          .concat(Conc.empty<number>().append(2))
          .concat(Conc(3).concat(Conc(4)));
        const indices: number[] = [];
        const actual            = conc.mapWithIndex((i, a) => {
          indices.push(i);
          return `${i}:${a}`;
        }).toArray;
        return indices.assert(deepEqualTo([0, 1, 2, 3])) && actual.assert(deepEqualTo(["0:1", "1:2", "2:3", "3:4"]));
      });

      test("ordinary Concat and Update propagate exact sentinel exception at index 1 after 2 callbacks", () => {
        const sentinelConcat = new Error("concat-sentinel");
        const sentinelUpdate = new Error("update-sentinel");
        const concatConc     = Conc(10, 20).concat(Conc(30, 40));
        const updateConc     = Conc(10, 20, 30, 40).unsafeUpdateAt(1, 25);

        let concatCalls = 0;
        const concatErr = catchError(() => {
          concatConc.mapWithIndex((i) => {
            concatCalls++;
            if (i === 1) throw sentinelConcat;
            return i;
          });
        });

        let updateCalls = 0;
        const updateErr = catchError(() => {
          updateConc.mapWithIndex((i) => {
            updateCalls++;
            if (i === 1) throw sentinelUpdate;
            return i;
          });
        });

        return (
          (concatErr === sentinelConcat).assert(isTrue) &&
          concatCalls.assert(strictEqualTo(2)) &&
          (updateErr === sentinelUpdate).assert(isTrue) &&
          updateCalls.assert(strictEqualTo(2))
        );
      });

      test("oversized (2^32) collection propagates exact sentinel exception after 1 callback", () => {
        const sentinel = new Error("map-sentinel");
        const conc     = makeOversizedNonByte().unsafeUpdateAt(0, 99);
        let calls      = 0;
        let seenIndex  = -1;
        let seenValue  = -1;
        const err      = catchError(() => {
          conc.mapWithIndex((i, a) => {
            calls++;
            seenIndex = i;
            seenValue = a;
            throw sentinel;
          });
        });
        return (
          (err === sentinel).assert(isTrue) &&
          calls.assert(strictEqualTo(1)) &&
          seenIndex.assert(strictEqualTo(0)) &&
          seenValue.assert(strictEqualTo(99))
        );
      });
    });

    suite("collectWhile", () => {
      test("preserves Just(null), stops on Nothing, and invokes callback exactly 3 times", () => {
        const seq = Conc(1, 2, 3, 4, 5);
        let calls = 0;
        const out = seq.collectWhile((n) => {
          calls++;
          if (n === 1) return Just<string | null>(null);
          if (n === 2) return Just<string | null>("v");
          return Nothing();
        });
        return calls.assert(strictEqualTo(3)) && out.toArray.assert(deepEqualTo([null, "v"]));
      });

      test("works across ByteChunk, Update, and Empty", () => {
        const byteOut = Conc.fromBuffer(new Uint8Array([1, 2, 3, 4])).collectWhile((b) =>
          b < 3 ? Just(b * 10) : Nothing(),
        );
        const updOut = Conc(1, 2, 3, 4)
          .unsafeUpdateAt(1, 20)
          .collectWhile((n) => (n < 30 && n !== 3 ? Just(n) : Nothing()));
        return (
          Conc.empty<number>()
            .collectWhile(() => Just(1))
            .isEmpty.assert(isTrue) &&
          byteOut.toArray.assert(deepEqualTo([10, 20])) &&
          updOut.toArray.assert(deepEqualTo([1, 20]))
        );
      });

      test("oversized Slice short-circuits on first Nothing without materializing", () => {
        const slice = makeOversizedNonByte().slice(1, 2 ** 32);
        let calls   = 0;
        const out   = slice.collectWhile(() => {
          calls++;
          return Nothing();
        });
        return calls.assert(strictEqualTo(1)) && out.isEmpty.assert(isTrue);
      });
    });

    suite("bounds validation", () => {
      test("unsafeGet rejects invalid indices and get returns Nothing across representations", () => {
        const badIndices = [-1, 0.5, 1.5, NaN, Infinity, -Infinity];
        const reps       = makeAllRepresentations();
        return reps
          .every(([_, conc]) => {
            const allBad = [...badIndices, conc.length, conc.length + 1];
            return allBad.every((idx) => {
              const err = catchError(() => conc.unsafeGet(idx));
              return err instanceof ArrayIndexOutOfBoundsError && conc.get(idx).isNothing();
            });
          })
          .assert(isTrue);
      });

      test("get preserves Just(undefined)", () => {
        return Conc<number | undefined>(1, undefined, 3)
          .get(1)
          .assert(strictEqualTo(Just(undefined)));
      });

      test("unsafeUpdateAt and updateAt reject non-integer indices on Chunk and Update", () => {
        const invalid = [0.5, 1.5, NaN, Infinity, -Infinity];
        const chunk   = Conc(10, 20, 30);
        const updated = chunk.unsafeUpdateAt(0, 11);
        return invalid
          .every(
            (idx) =>
              catchError(() => chunk.unsafeUpdateAt(idx, 99)) instanceof IndexOutOfBoundsError &&
              chunk.updateAt(idx, 99).isNothing() &&
              catchError(() => updated.unsafeUpdateAt(idx, 99)) instanceof IndexOutOfBoundsError &&
              updated.updateAt(idx, 99).isNothing(),
          )
          .assert(isTrue);
      });

      test("chunksOf rejects invalid sizes with RangeError on empty and non-empty Conc", () => {
        const invalid = [0, -1, 0.5, NaN, Infinity, -Infinity];
        const empty   = Conc.empty<number>();
        const non     = Conc(1, 2, 3);
        return invalid
          .every(
            (n) =>
              catchError(() => empty.chunksOf(n)) instanceof RangeError &&
              catchError(() => non.chunksOf(n)) instanceof RangeError,
          )
          .assert(isTrue);
      });

      test("chunksOf floors positive finite fractional sizes and preserves order", () => {
        return (
          Conc(1, 2, 3)
            .chunksOf(1.5)
            .toArray.map((c) => c.toArray)
            .assert(deepEqualTo([[1], [2], [3]])) &&
          Conc(1, 2, 3, 4, 5)
            .chunksOf(2)
            .toArray.map((c) => c.toArray)
            .assert(deepEqualTo([[1, 2], [3, 4], [5]])) &&
          Conc.empty<number>().chunksOf(1.5).isEmpty.assert(isTrue)
        );
      });
    });

    suite("property-based mixed operations", () => {
      test.io(
        "retained versions match ordinary arrays across mixed operations",
        Gen.intWith({ min: 0, max: 5 })
          .arrayWith({ minLength: 1, maxLength: 80 })
          .zip(Gen.intWith({ min: 0, max: 300 }).arrayN(80))
          .check(([ops, vals]) => {
            const concVersions: Conc<number>[] = [Conc(1, 2, 3)];
            const arrayVersions: number[][]    = [[1, 2, 3]];
            for (let k = 0; k < ops.length; k++) {
              const op  = ops[k]!;
              const v   = vals[k]!;
              const src = v % concVersions.length;
              const c0  = concVersions[src]!;
              const a0  = arrayVersions[src]!;
              if (op === 0) {
                concVersions.push(c0.append(v));
                arrayVersions.push([...a0, v]);
              } else if (op === 1) {
                concVersions.push(c0.prepend(v));
                arrayVersions.push([v, ...a0]);
              } else if (op === 2 && a0.length > 0) {
                const idx  = v % a0.length;
                const copy = [...a0];
                copy[idx]  = v + 1000;
                concVersions.push(c0.unsafeUpdateAt(idx, v + 1000));
                arrayVersions.push(copy);
              } else if (op === 3) {
                const otherIdx = (src + 1) % concVersions.length;
                if (a0.length + arrayVersions[otherIdx]!.length <= 512) {
                  concVersions.push(c0.concat(concVersions[otherIdx]!));
                  arrayVersions.push(a0.concat(arrayVersions[otherIdx]!));
                }
              } else if (op === 4 && a0.length > 1) {
                const start = v % a0.length;
                const end   = Math.min(a0.length, start + 1 + (v % a0.length));
                concVersions.push(c0.slice(start, end));
                arrayVersions.push(a0.slice(start, end));
              } else {
                concVersions.push(c0.append(v).prepend(v + 1));
                arrayVersions.push([v + 1, ...a0, v]);
              }
            }
            return concVersions
              .every((c, i) => {
                const expected = arrayVersions[i]!;
                return (
                  c.length === expected.length &&
                  JSON.stringify(c.toArray) === JSON.stringify(expected) &&
                  expected.every((val, idx) => Equatable.strictEquals(c.get(idx), Just(val)))
                );
              })
              .assert(isTrue);
          }),
      );
    });
  });

  suite("isConc", () => {
    test("accepts genuine Conc variants and rejects spread, own, shadowed, wrong, and primitives", () => {
      const empty     = Conc.empty<number>();
      const single    = Conc.single(1);
      const chunk     = Conc.fromArray([1, 2, 3]);
      const byteChunk = Conc.fromArray(new Uint8Array([1, 2]));
      const concat    = single.concat(chunk);
      const shadowed  = Conc.single(1);
      Object.defineProperty(shadowed, ConcTypeId, { value: ConcTypeId, configurable: true });
      const wrongInherited = Object.create({ [ConcTypeId]: Symbol.for("wrong") });

      return (
        isConc(empty).assert(isTrue) &&
        isConc(single).assert(isTrue) &&
        isConc(chunk).assert(isTrue) &&
        isConc(byteChunk).assert(isTrue) &&
        isConc(concat).assert(isTrue) &&
        isConc({ ...single }).assert(isFalse) &&
        isConc({ [ConcTypeId]: ConcTypeId }).assert(isFalse) &&
        isConc(shadowed).assert(isFalse) &&
        isConc(Object.create({ [ConcTypeId]: ConcTypeId })).assert(isTrue) &&
        isConc(wrongInherited).assert(isFalse) &&
        isConc({}).assert(isFalse) &&
        isConc(null).assert(isFalse) &&
        isConc(undefined).assert(isFalse) &&
        isConc(0).assert(isFalse) &&
        isConc("conc").assert(isFalse) &&
        isConc(true).assert(isFalse) &&
        isConc(Symbol()).assert(isFalse)
      );
    });
  });
});
