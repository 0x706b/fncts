import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";

import { deriveLazy as deriveLazyEq, deriveStruct as deriveEqStruct } from "@fncts/base/data/Eq/derivations";
import { HashEq } from "@fncts/base/data/HashEq";
import { Closure } from "@fncts/base/typeclass/Closure";
import { deriveLazy as deriveLazyMonoid, deriveStruct as deriveMonoidStruct } from "@fncts/base/typeclass/Monoid";
import { Semigroup } from "@fncts/base/typeclass/Semigroup";
import { deriveLazy as deriveLazySemigroup } from "@fncts/base/typeclass/Semigroup/derivations";
import { isJust } from "@fncts/test/control/Assertion";

suite("Non-pipeable typeclass operations", () => {
  suite("binary operations", () => {
    test("Eq, Ord and HashEq expose binary equality, including as a callback", () => {
      const E = HashEq<number>({ hash: (n) => n, equals: Eq.number.equals });
      return (
        Eq.string.equals("left", "left").assert(isTrue) &&
        Eq.string.equals("left", "right").assert(isFalse) &&
        Number.Ord.equals(1, 1).assert(isTrue) &&
        Number.Ord.equals(1, 2).assert(isFalse) &&
        E.equals(1, 1).assert(isTrue) &&
        E.equals(1, 2).assert(isFalse) &&
        Conc(1, 2).corresponds(Conc(1, 2), E.equals).assert(isTrue) &&
        Conc(1, 2).corresponds(Conc(1, 3), E.equals).assert(isFalse)
      );
    });

    test("Closure, Semigroup and Monoid combine left to right, including as a callback", () => {
      const C = Closure<string>({ combine: (x, y) => x + y });
      return (
        C.combine("left", "right").assert(strictEqualTo("leftright")) &&
        String.Semigroup.combine("left", "right").assert(strictEqualTo("leftright")) &&
        String.Monoid.combine("left", "right").assert(strictEqualTo("leftright")) &&
        ["left", "middle", "right"]
          .reduce(String.Monoid.combine, String.Monoid.nat)
          .assert(strictEqualTo("leftmiddleright"))
      );
    });

    test("compare preserves direction when called directly or passed to sort", () => {
      return (
        Number.Ord.compare(1, 2).assert(strictEqualTo(Ordering.LT)) &&
        Number.Ord.compare(2, 1).assert(strictEqualTo(Ordering.GT)) &&
        Number.Ord.compare(2, 2).assert(strictEqualTo(Ordering.EQ)) &&
        [3, 1, 2].sort(Number.Ord.compare).assert(deepEqualTo([1, 2, 3]))
      );
    });
  });

  suite("helpers", () => {
    test("Ord composition gives the left ordering precedence and consults the right only on ties", () => {
      type Pair = { first: number; second: number };
      const first  = Number.Ord.contramap((p: Pair) => p.first);
      let calls    = 0;
      const second = Ord<Pair>({
        equals: (x, y) => x.second === y.second,
        compare: (x, y) => {
          calls++;
          return Number.Ord.compare(x.second, y.second);
        },
      });
      const combined = Ord.getSemigroup<Pair>().combine(first, second);
      const M        = Ord.getMonoid<Pair>();
      const x        = { first: 1, second: 9 };
      const y        = { first: 2, second: 0 };
      const tied     = { first: 1, second: 10 };
      return (
        combined.compare(x, y).assert(strictEqualTo(Ordering.LT)) &&
        calls.assert(strictEqualTo(0)) &&
        combined.compare(x, tied).assert(strictEqualTo(Ordering.LT)) &&
        combined.compare(tied, x).assert(strictEqualTo(Ordering.GT)) &&
        combined.compare(x, x).assert(strictEqualTo(Ordering.EQ)) &&
        calls.assert(strictEqualTo(3)) &&
        combined.equals(x, tied).assert(isFalse) &&
        combined.equals(x, x).assert(isTrue) &&
        M.nat.compare(x, y).assert(strictEqualTo(Ordering.EQ)) &&
        M.combine(M.nat, first).compare(x, y).assert(strictEqualTo(Ordering.LT)) &&
        M.combine(first, M.nat).compare(y, x).assert(strictEqualTo(Ordering.GT))
      );
    });

    test("Semigroup min/max adapt the retained curried Ord helpers and keep the left value on ties", () => {
      const O     = Number.Ord.contramap((value: { rank: number }) => value.rank);
      const left  = { rank: 1 };
      const right = { rank: 1 };
      return (
        Semigroup.min(Number.Ord).combine(1, 2).assert(strictEqualTo(1)) &&
        Semigroup.min(Number.Ord).combine(2, 1).assert(strictEqualTo(1)) &&
        Semigroup.max(Number.Ord).combine(1, 2).assert(strictEqualTo(2)) &&
        Semigroup.max(Number.Ord).combine(2, 1).assert(strictEqualTo(2)) &&
        Number.Ord.min(1, 2).assert(strictEqualTo(1)) &&
        Number.Ord.max(1, 2).assert(strictEqualTo(2)) &&
        Semigroup.min(O).combine(left, right).assert(strictEqualTo(left)) &&
        Semigroup.max(O).combine(left, right).assert(strictEqualTo(left))
      );
    });

    test("Eq contramap/intersection and Ord contramap keep their pipeable helper contracts", () => {
      type Entry = { key: string; rank: number };
      const key  = Eq.string.contramap((entry: Entry) => entry.key);
      const rank = Number.Ord.contramap((entry: Entry) => entry.rank);
      const E    = key.intersection(rank);
      const x    = { key: "a", rank: 1 };
      const y    = { key: "a", rank: 2 };
      return (
        key.equals(x, y).assert(isTrue) &&
        E.equals(x, y).assert(isFalse) &&
        E.equals(x, { key: "b", rank: 1 }).assert(isFalse) &&
        E.equals(x, { ...x }).assert(isTrue) &&
        rank.compare(x, y).assert(strictEqualTo(Ordering.LT)) &&
        rank.equals(x, y).assert(isFalse) &&
        rank.equals(x, { key: "b", rank: 1 }).assert(isTrue)
      );
    });
  });

  suite("lazy derivations", () => {
    test("Eq initializes on the first binary call and caches its instance", () => {
      let calls = 0;
      const E   = deriveLazyEq(() => {
        calls++;
        return Eq.string;
      });
      return (
        calls.assert(strictEqualTo(0)) &&
        E.equals("a", "b").assert(isFalse) &&
        E.equals("a", "a").assert(isTrue) &&
        calls.assert(strictEqualTo(1))
      );
    });

    test("Semigroup initializes on the first binary call and caches its instance", () => {
      let calls = 0;
      const S   = deriveLazySemigroup(() => {
        calls++;
        return String.Semigroup;
      });
      return (
        calls.assert(strictEqualTo(0)) &&
        S.combine("a", "b").assert(strictEqualTo("ab")) &&
        S.combine("b", "a").assert(strictEqualTo("ba")) &&
        calls.assert(strictEqualTo(1))
      );
    });

    test("Monoid shares one cached instance between nat and binary combination", () => {
      let calls = 0;
      const M   = deriveLazyMonoid(() => {
        calls++;
        return String.Monoid;
      });
      return (
        calls.assert(strictEqualTo(0)) &&
        M.nat.assert(strictEqualTo("")) &&
        M.combine("a", "b").assert(strictEqualTo("ab")) &&
        M.combine("b", "a").assert(strictEqualTo("ba")) &&
        M.nat.assert(strictEqualTo("")) &&
        calls.assert(strictEqualTo(1))
      );
    });

    test("Monoid can initialize through combine before nat and use its recursive handle", () => {
      let calls = 0;
      const M   = deriveLazyMonoid<string>((self) => {
        calls++;
        return { nat: "", combine: (x, y) => self.nat + x + y };
      });
      return (
        calls.assert(strictEqualTo(0)) &&
        M.combine("a", "b").assert(strictEqualTo("ab")) &&
        M.nat.assert(strictEqualTo("")) &&
        M.combine("b", "a").assert(strictEqualTo("ba")) &&
        calls.assert(strictEqualTo(1))
      );
    });
  });

  suite("structural derivations", () => {
    test("Eq compares required and optional fields", () => {
      const E = deriveEqStruct<{ required: string; optional?: string }>(
        { required: Eq.string },
        { optional: Eq.string },
      );
      return (
        E.equals({ required: "a" }, { required: "a" }).assert(isTrue) &&
        E.equals({ required: "a" }, { required: "b" }).assert(isFalse) &&
        E.equals({ required: "a", optional: "x" }, { required: "a", optional: "x" }).assert(isTrue) &&
        E.equals({ required: "a", optional: "x" }, { required: "a", optional: "y" }).assert(isFalse) &&
        E.equals({ required: "a" }, { required: "a", optional: "x" }).assert(isFalse) &&
        E.equals({ required: "a", optional: "x" }, { required: "a" }).assert(isFalse)
      );
    });

    test("Semigroup combines required and optional fields in operand order and preserves one-sided fields", () => {
      const S = Semigroup.deriveStruct<{ required: string; optional?: string }>(
        { required: String.Semigroup },
        { optional: String.Semigroup },
      );
      return (
        S.combine({ required: "a", optional: "x" }, { required: "b", optional: "y" }).assert(
          deepEqualTo({ required: "ab", optional: "xy" }),
        ) &&
        S.combine({ required: "a" }, { required: "b", optional: "y" }).assert(
          deepEqualTo({ required: "ab", optional: "y" }),
        ) &&
        S.combine({ required: "a", optional: "x" }, { required: "b" }).assert(
          deepEqualTo({ required: "ab", optional: "x" }),
        )
      );
    });

    test("Monoid derives required/optional identities and left-to-right combination", () => {
      const M = deriveMonoidStruct<{ required: string; optional?: string }>(
        { required: String.Monoid },
        { optional: String.Monoid },
      );
      const value = { required: "a", optional: "x" };
      return (
        M.nat.assert(deepEqualTo({ required: "", optional: "" })) &&
        M.combine(value, { required: "b", optional: "y" }).assert(deepEqualTo({ required: "ab", optional: "xy" })) &&
        M.combine(M.nat, value).assert(deepEqualTo(value)) &&
        M.combine(value, M.nat).assert(deepEqualTo(value))
      );
    });
  });

  suite("consumers", () => {
    test("SortedMap uses extracted compare and combine operations without reversing operands", () => {
      const map = SortedMap.make<number, string>(Number.Ord)
        .set(2, "middle")
        .set(1, "left")
        .set(3, "right")
        .setWith(2, "+new", String.Semigroup);
      return (
        Array.from(map).assert(
          deepEqualTo([
            [1, "left"],
            [2, "middle+new"],
            [3, "right"],
          ]),
        ) && map.getGte(2).assert(isJust(strictEqualTo("middle+new")))
      );
    });
  });
});
