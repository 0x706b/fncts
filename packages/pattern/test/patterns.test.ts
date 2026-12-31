import type { PatternMatcher } from "@fncts/pattern/PatternMatcher";

import { Guard } from "@fncts/base/data/Guard";
import { InvalidPatternError } from "@fncts/pattern/errors";
import { isMatching } from "@fncts/pattern/Match";
import { P, PatternNodeSymbol, PatternNodeVariance } from "@fncts/pattern/Pattern";

function expectInvalidPattern(category: string, fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch (err) {
    return err instanceof InvalidPatternError && err.category === category;
  }
}

function expectExtraNodeFields<P extends object>(pattern: P, /** @@ auto */ matcher: PatternMatcher<P>): boolean {
  return ["extra", Symbol("extra")].every((key) =>
    [true, false].every((enumerable) => {
      const extra = Object.defineProperty({ ...pattern }, key, { value: "x", enumerable });
      return expectInvalidPattern("UnexpectedField", () => matcher.prepare(extra, new WeakSet()));
    }),
  );
}

suite("patterns (literals, primitives, objects, tuples, arrays)", () => {
  suite("native node preparation", () => {
    test("rejects extra own string and symbol fields on every native node", () =>
      expectExtraNodeFields(P._).assert(isTrue) &&
      expectExtraNodeFields(P.number).assert(isTrue) &&
      expectExtraNodeFields(P.array(P.number)).assert(isTrue) &&
      expectExtraNodeFields(P.optional(P.number)).assert(isTrue) &&
      expectExtraNodeFields(P.union(1, 2)).assert(isTrue) &&
      expectExtraNodeFields(P.intersection(P.number, 1)).assert(isTrue) &&
      expectExtraNodeFields(P.not(1)).assert(isTrue) &&
      expectExtraNodeFields(P.when(() => true)).assert(isTrue) &&
      expectExtraNodeFields(P.type<number>(Guard((value): value is number => typeof value === "number"))).assert(
        isTrue,
      ) &&
      expectExtraNodeFields(P.select("n", P.number)).assert(isTrue) &&
      expectExtraNodeFields(P.select(P.number)).assert(isTrue));

    test("rejects spread node extras through automatic evidence", () => {
      const extra = Symbol("extra");
      return (
        expectInvalidPattern("UnexpectedField", () => isMatching({ ...P.number, extra: "x" }, 1)).assert(isTrue) &&
        expectInvalidPattern("UnexpectedField", () => isMatching({ ...P.number, [extra]: "x" }, 1)).assert(isTrue)
      );
    });

    test("rejects missing fields, wrong tags, inherited fields, and unsupported prototypes", () => {
      const missingKind    = { [PatternNodeSymbol]: "Primitive" } as typeof P.number;
      const missingBrand   = { kind: "number" } as typeof P.number;
      const wrongTag       = { ...P.number, [PatternNodeSymbol]: "Wildcard" } as unknown as typeof P.number;
      const inherited      = Object.create(P.number) as typeof P.number;
      const arrayNode      = P.array(undefined);
      const missingItem    = { [PatternNodeSymbol]: "Array" } as typeof arrayNode;
      const optional       = P.optional(undefined);
      const missingPattern = { [PatternNodeSymbol]: "Optional" } as typeof optional;
      class NumberNode {
        readonly [PatternNodeSymbol] = "Primitive" as const;
        readonly kind                = "number" as const;
      }
      return (
        expectInvalidPattern("MissingField", () => isMatching(missingKind, 1)).assert(isTrue) &&
        expectInvalidPattern("MissingField", () => isMatching(missingBrand, 1)).assert(isTrue) &&
        expectInvalidPattern("UnsupportedShape", () => isMatching(wrongTag, 1)).assert(isTrue) &&
        expectInvalidPattern("UnsupportedShape", () => isMatching(inherited, 1)).assert(isTrue) &&
        expectInvalidPattern("UnsupportedShape", () => isMatching(new NumberNode(), 1)).assert(isTrue) &&
        expectInvalidPattern("MissingField", () => isMatching(missingItem, [])).assert(isTrue) &&
        expectInvalidPattern("MissingField", () => isMatching(missingPattern, undefined)).assert(isTrue)
      );
    });

    test("rejects malformed primitive, predicate, guard, and capture payloads during preparation", () => {
      const primitive = { ...P.number, kind: "invalid" } as unknown as typeof P.number;
      const predicate = { ...P.when(() => true), predicate: null } as unknown as ReturnType<typeof P.when>;
      const typeNode  = P.type<number>(Guard((value): value is number => typeof value === "number"));
      const named     = P.select("n");
      const badName   = { ...named, name: 1 } as unknown as typeof named;
      return (
        expectInvalidPattern("UnsupportedShape", () => isMatching(primitive, 1)).assert(isTrue) &&
        expectInvalidPattern("UnsupportedShape", () => isMatching(predicate, 1)).assert(isTrue) &&
        [null, undefined, {}, { is: 1 }]
          .every((guard) =>
            expectInvalidPattern("UnsupportedShape", () =>
              isMatching({ ...typeNode, guard } as unknown as typeof typeNode, 1),
            ),
          )
          .assert(isTrue) &&
        expectInvalidPattern("InvalidCapture", () => isMatching(badName, 1)).assert(isTrue)
      );
    });

    test("preserves valid null-prototype nodes and optional predicate variance metadata", () => {
      const number    = Object.assign(Object.create(null), P.number) as typeof P.number;
      const predicate = { ...P.when(() => true), [PatternNodeVariance]: undefined };
      return isMatching(number, 1).assert(isTrue) && isMatching(predicate, 1).assert(isTrue);
    });
  });
  suite("literals and SameValueZero", () => {
    test("matches exact primitives", () =>
      isMatching("hello", "hello").assert(isTrue) &&
      isMatching("hello", "world").assert(isFalse) &&
      isMatching(42, 42).assert(isTrue) &&
      isMatching(42, "42").assert(isFalse) &&
      isMatching(true, true).assert(isTrue) &&
      isMatching(true, false).assert(isFalse) &&
      isMatching(10n, 10n).assert(isTrue) &&
      isMatching(10n, 10).assert(isFalse) &&
      isMatching(null, null).assert(isTrue) &&
      isMatching(null, undefined).assert(isFalse) &&
      isMatching(undefined, undefined).assert(isTrue) &&
      isMatching(undefined, null).assert(isFalse));

    test("matches symbols by identity", () => {
      const s1 = Symbol("a");
      const s2 = Symbol("a");
      return isMatching(s1, s1).assert(isTrue) && isMatching(s1, s2).assert(isFalse);
    });

    test("uses SameValueZero for NaN and signed zero", () =>
      isMatching(NaN, NaN).assert(isTrue) &&
      isMatching(NaN, 0).assert(isFalse) &&
      isMatching(0, -0).assert(isTrue) &&
      isMatching(-0, 0).assert(isTrue));
  });

  suite("primitive nodes and wildcard", () => {
    test("wildcard matches any present value including null and undefined", () =>
      isMatching(P._, 1).assert(isTrue) &&
      isMatching(P._, null).assert(isTrue) &&
      isMatching(P._, undefined).assert(isTrue) &&
      isMatching(P._, { a: 1 }).assert(isTrue));

    test("typeof primitive categories", () =>
      isMatching(P.string, "x").assert(isTrue) &&
      isMatching(P.string, 1).assert(isFalse) &&
      isMatching(P.number, 0).assert(isTrue) &&
      isMatching(P.number, NaN).assert(isTrue) &&
      isMatching(P.number, Infinity).assert(isTrue) &&
      isMatching(P.number, -Infinity).assert(isTrue) &&
      isMatching(P.number, "0").assert(isFalse) &&
      isMatching(P.boolean, false).assert(isTrue) &&
      isMatching(P.boolean, 0).assert(isFalse) &&
      isMatching(P.bigint, 1n).assert(isTrue) &&
      isMatching(P.bigint, 1).assert(isFalse) &&
      isMatching(P.symbol, Symbol("s")).assert(isTrue) &&
      isMatching(P.symbol, "s").assert(isFalse));

    test("nullish and nonNullable", () =>
      isMatching(P.nullish, null).assert(isTrue) &&
      isMatching(P.nullish, undefined).assert(isTrue) &&
      isMatching(P.nullish, 0).assert(isFalse) &&
      isMatching(P.nullish, "").assert(isFalse) &&
      isMatching(P.nonNullable, 0).assert(isTrue) &&
      isMatching(P.nonNullable, "").assert(isTrue) &&
      isMatching(P.nonNullable, false).assert(isTrue) &&
      isMatching(P.nonNullable, null).assert(isFalse) &&
      isMatching(P.nonNullable, undefined).assert(isFalse));
  });

  suite("objects", () => {
    test("empty, single, and multiple fields with extra candidate keys", () =>
      isMatching({}, {}).assert(isTrue) &&
      isMatching({}, { extra: 1 }).assert(isTrue) &&
      isMatching({}, null).assert(isFalse) &&
      isMatching({}, "str").assert(isFalse) &&
      isMatching({ a: 1 }, { a: 1, b: 2 }).assert(isTrue) &&
      isMatching({ a: 1, b: "x" }, { a: 1, b: "x", c: true }).assert(isTrue) &&
      isMatching({ a: 1, b: "x" }, { a: 1, b: "y" }).assert(isFalse));

    test("distinguishes absent field from explicit undefined", () =>
      isMatching({ a: undefined }, {}).assert(isFalse) &&
      isMatching({ a: undefined }, { a: undefined }).assert(isTrue) &&
      isMatching({ a: P._ }, {}).assert(isFalse) &&
      isMatching({ a: P._ }, { a: undefined }).assert(isTrue));

    test("accepts inherited candidate properties and callable objects with fields", () => {
      const proto = { inherited: "ok" };
      const child = Object.create(proto) as { inherited: string; own: number };
      child.own   = 1;
      const fn    = Object.assign(() => 1, { tag: "callable" });
      return (
        isMatching({ inherited: "ok", own: 1 }, child).assert(isTrue) &&
        isMatching({ tag: "callable" }, fn).assert(isTrue) &&
        isMatching({ tag: "other" }, fn).assert(isFalse)
      );
    });

    test("supports symbol keys and preserves own enumerable order", () => {
      const sym             = Symbol("k");
      const order: string[] = [];
      const candidate       = {
        get a() {
          order.push("a");
          return 1;
        },
        get [sym]() {
          order.push("sym");
          return 2;
        },
      };
      const matched = isMatching({ a: 1, [sym]: 2 }, candidate);
      return matched.assert(isTrue) && order.assert(deepEqualTo(["a", "sym"]));
    });

    test("reads each visited property at most once per node visit", () => {
      let reads       = 0;
      const candidate = {
        get x() {
          reads += 1;
          return 42;
        },
      };
      const matched = isMatching({ x: 42 }, candidate);
      return matched.assert(isTrue) && reads.assert(strictEqualTo(1));
    });

    test("propagates accessor exceptions unchanged", () => {
      const boom      = new Error("getter boom");
      const candidate = {
        get x(): number {
          throw boom;
        },
      };
      let caught: unknown;
      try {
        isMatching({ x: 1 }, candidate);
      } catch (err) {
        caught = err;
      }
      return (caught === boom).assert(isTrue);
    });

    test("rejects class-instance, missing, extra, and cyclic patterns", () => {
      class Box {
        a = 1;
      }
      const cyclic: Record<string, unknown> = {};
      cyclic["self"]      = cyclic;
      const shared        = { leaf: 1 };
      const acyclicShared = { left: shared, right: shared };

      return (
        expectInvalidPattern("UnsupportedShape", () => isMatching(new Box(), { a: 1 })).assert(isTrue) &&
        expectInvalidPattern("MissingField", () => isMatching({} as { a: number }, { a: 1 })).assert(isTrue) &&
        expectInvalidPattern("UnexpectedField", () =>
          isMatching({ a: 1, b: 2 } as { a: number }, { a: 1, b: 2 }),
        ).assert(isTrue) &&
        expectInvalidPattern("CyclicPattern", () =>
          isMatching(cyclic as { self: { self: {} } }, { self: { self: {} } }),
        ).assert(isTrue) &&
        isMatching(acyclicShared, { left: { leaf: 1 }, right: { leaf: 1 } }).assert(isTrue)
      );
    });
  });

  suite("tuples and arrays", () => {
    test("tuple enforces exact length and element order", () =>
      isMatching([], []).assert(isTrue) &&
      isMatching([], [1]).assert(isFalse) &&
      isMatching([1], [1]).assert(isTrue) &&
      isMatching([1, "a"], [1, "a"]).assert(isTrue) &&
      isMatching([1, "a"], [1, "a", true]).assert(isFalse) &&
      isMatching([1, "a"], [1]).assert(isFalse) &&
      isMatching([1, "a"], { 0: 1, 1: "a", length: 2 }).assert(isFalse));

    test("array matches empty, single, and multiple elements", () =>
      isMatching(P.array(P.number), []).assert(isTrue) &&
      isMatching(P.array(P.number), [1]).assert(isTrue) &&
      isMatching(P.array(P.number), [1, 2, 3]).assert(isTrue) &&
      isMatching(P.array(P.number), [1, "bad", 3]).assert(isFalse) &&
      isMatching(P.array(P.number), "not-array").assert(isFalse));

    test("rejects holes in sparse arrays and tuples without reading inherited numeric properties", () => {
      const proto  = Object.assign(Object.create(Array.prototype), { 0: "text" });
      const sparse = new Array(1);
      Object.setPrototypeOf(sparse, proto);
      const plainSparse    = new Array(1);
      const sparseForArray = new Array(2);
      sparseForArray[1]    = 5;

      return (
        Array.isArray(sparse).assert(isTrue) &&
        isMatching([undefined], sparse).assert(isFalse) &&
        isMatching(["text"], sparse).assert(isFalse) &&
        isMatching([P._], sparse).assert(isFalse) &&
        isMatching([undefined], plainSparse).assert(isFalse) &&
        isMatching([P._], plainSparse).assert(isFalse) &&
        isMatching([undefined], [undefined]).assert(isTrue) &&
        isMatching(P.array(P.number), []).assert(isTrue) &&
        isMatching(P.array(P.number), sparseForArray).assert(isFalse) &&
        isMatching(P.array(undefined), sparseForArray).assert(isFalse) &&
        isMatching(P.array(P._), sparseForArray).assert(isFalse) &&
        isMatching(P._, sparse).assert(isTrue)
      );
    });

    test("rejects extra enumerable non-index keys and sparse tuple patterns", () => {
      const extraKeyTuple      = Object.assign([1], { tag: "bad" }) as unknown as [number];
      const sparseTuplePattern = new Array(1) as [undefined];
      return (
        expectInvalidPattern("UnexpectedField", () => isMatching(extraKeyTuple, [1])).assert(isTrue) &&
        expectInvalidPattern("MissingField", () => isMatching(sparseTuplePattern, [undefined])).assert(isTrue)
      );
    });

    test("reads each own array index at most once per visit", () => {
      let reads           = 0;
      const arr: number[] = [];
      Object.defineProperty(arr, 0, {
        enumerable: true,
        get() {
          reads += 1;
          return 7;
        },
      });
      const matched = isMatching([7], arr);
      return matched.assert(isTrue) && reads.assert(strictEqualTo(1));
    });
  });

  suite("optional, union, intersection, not, and when", () => {
    test("optional accepts absent, undefined, and matching defined values without invoking inner on skip", () => {
      let calls   = 0;
      const inner = P.when((v: unknown) => {
        calls += 1;
        return v === "ok";
      });
      const pat            = { a: P.optional(inner) };
      const rAbsent        = isMatching(pat, {});
      const rUndefined     = isMatching(pat, { a: undefined });
      const callsAfterSkip = calls;
      const rMatch         = isMatching(pat, { a: "ok" });
      const rMiss          = isMatching(pat, { a: "bad" });
      return (
        rAbsent.assert(isTrue) &&
        rUndefined.assert(isTrue) &&
        callsAfterSkip.assert(strictEqualTo(0)) &&
        rMatch.assert(isTrue) &&
        rMiss.assert(isFalse) &&
        calls.assert(strictEqualTo(2))
      );
    });

    test("optional propagates absence semantics through union and intersection", () => {
      const unionPat    = { a: P.union("x", P.optional("y")) };
      const interPat    = { a: P.intersection(P.optional(P.string), P.optional("ok")) };
      const nonOptInter = { a: P.intersection(P.optional(P.string), P.string) };
      return (
        isMatching(unionPat, {}).assert(isTrue) &&
        isMatching(unionPat, { a: undefined }).assert(isTrue) &&
        isMatching(unionPat, { a: "x" }).assert(isTrue) &&
        isMatching(unionPat, { a: "y" }).assert(isTrue) &&
        isMatching(unionPat, { a: "z" }).assert(isFalse) &&
        isMatching(interPat, {}).assert(isTrue) &&
        isMatching(interPat, { a: undefined }).assert(isTrue) &&
        isMatching(interPat, { a: "ok" }).assert(isTrue) &&
        isMatching(interPat, { a: "nope" }).assert(isFalse) &&
        isMatching(nonOptInter, {}).assert(isFalse) &&
        isMatching(nonOptInter, { a: "ok" }).assert(isTrue)
      );
    });

    test("not negates present values and rejects absent object fields", () => {
      let innerCalls = 0;
      const inner    = P.when((v: unknown) => {
        innerCalls += 1;
        return v === "a";
      });
      const rAbsent          = isMatching({ x: P.not(inner) }, {});
      const callsAfterAbsent = innerCalls;
      const rUndefined       = isMatching({ x: P.not("a") }, { x: undefined });
      const rSame            = isMatching({ x: P.not("a") }, { x: "a" });
      const rDiff            = isMatching({ x: P.not("a") }, { x: "b" });
      return (
        rAbsent.assert(isFalse) &&
        callsAfterAbsent.assert(strictEqualTo(0)) &&
        rUndefined.assert(isTrue) &&
        rSame.assert(isFalse) &&
        rDiff.assert(isTrue)
      );
    });

    test("union and intersection short-circuit in argument order", () => {
      const order: string[] = [];
      const u               = P.union(
        P.when(() => {
          order.push("u1");
          return true;
        }),
        P.when(() => {
          order.push("u2");
          return true;
        }),
      );
      const uRes = isMatching(u, 1);

      const iOrder: string[] = [];
      const i                = P.intersection(
        P.when(() => {
          iOrder.push("i1");
          return false;
        }),
        P.when(() => {
          iOrder.push("i2");
          return true;
        }),
      );
      const iRes = isMatching(i, 1);

      return (
        uRes.assert(isTrue) &&
        order.assert(deepEqualTo(["u1"])) &&
        iRes.assert(isFalse) &&
        iOrder.assert(deepEqualTo(["i1"]))
      );
    });

    test("construction does not invoke predicates and predicate errors propagate unchanged", () => {
      let calls  = 0;
      const boom = new Error("pred boom");
      const pred = P.when(() => {
        calls += 1;
        throw boom;
      });
      const callsAfterConstruct = calls;
      let caught: unknown;
      try {
        isMatching(pred, 1);
      } catch (err) {
        caught = err;
      }
      return (
        callsAfterConstruct.assert(strictEqualTo(0)) &&
        calls.assert(strictEqualTo(1)) &&
        (caught === boom).assert(isTrue)
      );
    });

    test("rejects empty union and intersection at compile time and runtime", () => {
      // Never-invoked compile-time check
      function _negativeEmptyLogical() {
        // @ts-expect-error union requires at least one member
        P.union();
        // @ts-expect-error intersection requires at least one member
        P.intersection();
      }
      const emptyUnion = { ...P.union(1), patterns: [] } as unknown as ReturnType<typeof P.union<readonly [number]>>;
      const emptyInter = { ...P.intersection(1), patterns: [] } as unknown as ReturnType<
        typeof P.intersection<readonly [number]>
      >;
      return (
        expectInvalidPattern("EmptyLogical", () => isMatching(emptyUnion, 1)).assert(isTrue) &&
        expectInvalidPattern("EmptyLogical", () => isMatching(emptyInter, 1)).assert(isTrue)
      );
    });

    test("when requires strict boolean true return", () => {
      const truthy = P.when(() => "yes" as unknown as boolean);
      return isMatching(truthy, 1).assert(isFalse);
    });
  });
});
