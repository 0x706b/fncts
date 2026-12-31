import { isMaybe, MaybeTypeId } from "@fncts/base/data/Maybe";
import { hasInheritedTypeId } from "@fncts/base/util/predicates";

suite("Maybe", () => {
  suite("ap", () => {
    test(
      "Just ap Just",
      Just((n: number) => n + 1)
        .ap(Just(1))
        .assert(strictEqualTo(Just(2))),
    );
    test(
      "Just ap Nothing",
      Just((n: number) => n + 1)
        .ap(Nothing())
        .assert(strictEqualTo(Nothing())),
    );
    test("Nothing ap Just", Nothing<(n: number) => number>().ap(Just(1)).assert(strictEqualTo(Nothing())));
    test("Nothing ap Nothing", Nothing<(n: number) => number>().ap(Nothing()).assert(strictEqualTo(Nothing())));
  });

  suite("flatMap", () => {
    test(
      "Just flatMap Just",
      Just(1)
        .flatMap((n) => Just(n + 1))
        .assert(strictEqualTo(Just(2))),
    );
    test(
      "Just flatMap Nothing",
      Just(1)
        .flatMap(() => Nothing())
        .assert(strictEqualTo(Nothing())),
    );
    test(
      "Nothing flatMap Just",
      Nothing<number>()
        .flatMap((n) => Just(n + 1))
        .assert(strictEqualTo(Nothing())),
    );
    test(
      "Nothing flatMap Nothing",
      Nothing<number>()
        .flatMap(() => Nothing())
        .assert(strictEqualTo(Nothing())),
    );
  });

  test(
    "some",
    Just(1)
      .some((n) => n === 1)
      .assert(strictEqualTo(true)) &&
      Just(2)
        .some((n) => n === 1)
        .assert(strictEqualTo(false)) &&
      Nothing<number>()
        .some((n) => n === 1)
        .assert(strictEqualTo(false)),
  );

  test(
    "filter",
    Just(42)
      .filter((n) => n === 42)
      .assert(strictEqualTo(Just(42))) &&
      Just(42)
        .filter((n) => n === 43)
        .assert(strictEqualTo(Nothing())) &&
      Nothing<number>()
        .filter((n) => n === 42)
        .assert(strictEqualTo(Nothing())),
  );

  suite("isMaybe", () => {
    test("accepts Just and Nothing, retains inherited IO marker, and rejects invalid inputs", () => {
      const IOTypeId = Symbol.for("fncts.io.IO");
      const just     = Just(1);
      const nothing  = Nothing<number>();
      const shadowed = Just(1);
      Object.defineProperty(shadowed, MaybeTypeId, { value: MaybeTypeId, configurable: true });
      const wrongInherited = Object.create({ [MaybeTypeId]: Symbol.for("wrong") });

      return (
        isMaybe(just).assert(isTrue) &&
        isMaybe(nothing).assert(isTrue) &&
        hasInheritedTypeId(just, IOTypeId).assert(isTrue) &&
        hasInheritedTypeId(nothing, IOTypeId).assert(isTrue) &&
        isMaybe({ ...just }).assert(isFalse) &&
        isMaybe({ ...nothing }).assert(isFalse) &&
        isMaybe({ [MaybeTypeId]: MaybeTypeId }).assert(isFalse) &&
        isMaybe(shadowed).assert(isFalse) &&
        isMaybe(Object.create({ [MaybeTypeId]: MaybeTypeId })).assert(isTrue) &&
        isMaybe(wrongInherited).assert(isFalse) &&
        isMaybe({}).assert(isFalse) &&
        isMaybe(null).assert(isFalse) &&
        isMaybe(undefined).assert(isFalse) &&
        isMaybe(0).assert(isFalse) &&
        isMaybe("maybe").assert(isFalse) &&
        isMaybe(true).assert(isFalse) &&
        isMaybe(Symbol()).assert(isFalse)
      );
    });
  });
});
