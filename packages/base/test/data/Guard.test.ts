import type { Brand } from "@fncts/base/data/Branded";
import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";

import { Validation } from "@fncts/base/data/Branded";
import { Guard } from "@fncts/base/data/Guard";
import { deriveTuple } from "@fncts/base/data/Guard/api";

function cases(name: string, guard: Guard<unknown>, pass: unknown[], fail: unknown[]) {
  test(
    name,
    () =>
      pass.map(guard.is).assert(deepEqualTo(pass.map(() => true))) &&
      fail.map(guard.is).assert(deepEqualTo(fail.map(() => false))),
  );
}

function exact<A>() {
  return <B extends A>(guard: Guard<B> & ([A] extends [B] ? unknown : never)) => guard;
}

suite.concurrent("Guard", () => {
  suite("selection", () => {
    const symbol = Symbol();
    cases("string", Derive<Guard<string>>(), [""], [1, null]);
    cases("number", Derive<Guard<number>>(), [1], ["1", undefined]);
    cases("boolean", Derive<Guard<boolean>>(), [true, false], [0]);
    cases("bigint", Derive<Guard<bigint>>(), [1n], [1]);
    cases("symbol", Derive<Guard<symbol>>(), [symbol], ["s"]);
    cases("null", Derive<Guard<null>>(), [null], [undefined, 0]);
    cases("undefined", Derive<Guard<undefined>>(), [undefined], [null, 0]);
    cases("unknown", Derive<Guard<unknown>>(), [null, undefined, {}, 1, "", symbol], []);
    cases("literal", Derive<Guard<"a">>(), ["a"], ["b", 1]);
    cases("string or number", Derive<Guard<string | number>>(), ["a", 1], [true]);
    cases("string or null", Derive<Guard<string | null>>(), ["a", null], [undefined, 1]);
    cases("number or undefined", Derive<Guard<number | undefined>>(), [1, undefined], [null, "a"]);
    cases("nullable string", Derive<Guard<string | null | undefined>>(), ["a", null, undefined], [1]);
    cases("property key", Derive<Guard<PropertyKey>>(), ["a", 1, symbol], [null, true]);
    cases("nullable literal", Guard.nullable(Guard.literal("a")), ["a", null, undefined], ["b", 1]);
    const widened: Guard<string | number> = Guard.string;
    cases("widening preserves predicate", widened, ["a"], [1]);
  });

  const nonObjects = [null, undefined, 1, "", [], () => 1];
  suite("fields", () => {
    const key       = Symbol();
    const own       = Object.assign(Object.create(null), { x: "a" });
    const inherited = Object.create({ x: "a" });
    const valid     = [own, { x: "a", extra: 1, hasOwnProperty: false }];
    const invalid   = [...nonObjects, { x: 1 }, Object.assign([], { x: "a" })];
    for (const [name, guard] of [
      ["struct", Guard.struct({ x: Guard.string })],
      ["derived", Derive<Guard<{ x: string }>>()],
    ] as const) {
      cases(name, guard, valid, [...invalid, {}, inherited, { x: undefined }]);
    }
    const optional = [...valid, {}, { x: undefined }, Object.create({ x: 1 })];
    cases("partial", Guard.partial({ x: Guard.string }), optional, [...invalid, { x: null }]);
    cases("derived optional", Derive<Guard<{ x?: string }>>(), optional, [...invalid, { x: null }]);
    cases(
      "nullable partial",
      Guard.partial({ x: Guard.union(Guard.string, Guard.null) }),
      [...optional, { x: null }],
      invalid,
    );
    cases("nullable optional", Derive<Guard<{ x?: string | null }>>(), [...optional, { x: null }], invalid);
    const fields  = { [key]: Guard.string };
    const present = { [key]: "a" };
    const missing = [{}, Object.create(present)];
    const wrong   = [{ [key]: 1 }];
    cases("symbol struct", Guard.struct(fields), [present], [...missing, ...wrong]);
    cases("derived symbol", Derive<Guard<{ [key]: string }>>(), [present], [...missing, ...wrong]);
    cases("symbol partial", Guard.partial(fields), [present, ...missing], wrong);
    cases("derived optional symbol", Derive<Guard<{ [key]?: string }>>(), [present, ...missing], wrong);
  });

  suite("records", () => {
    const key  = Symbol();
    const pass = [
      {},
      { x: 1 },
      { [key]: 1 },
      Object.create({ x: false }),
      Object.defineProperty({}, "x", { value: false }),
    ];
    const symbols = [{ [key]: false }, Object.defineProperty({}, key, { value: false })];
    const fail    = [...nonObjects, { x: 1, y: false }];
    cases("dictionary", Derive<Guard<Record<string, number>>>(), [...pass, ...symbols], fail);
    cases("record", Guard.record(Guard.number), pass, [...fail, ...symbols]);
    cases("derived record", Derive<Guard<Record<PropertyKey, number>>>(), pass, [...fail, ...symbols]);
  });

  suite("arrays", () => {
    const hole   = new Array(1);
    const pass   = [[1], [1, 2]];
    const fail   = [null, {}, "", [1, "a"]];
    const maybe  = Guard.union(Guard.number, Guard.undefined);
    const arrays = [
      Guard.array(Guard.number),
      Guard.readonlyArray(Guard.number),
      Derive<Guard<number[]>>(),
      Derive<Guard<readonly number[]>>(),
    ];
    arrays.forEach((guard, i) => cases(`ordinary ${i}`, guard, [[], ...pass], [...fail, hole]));
    cases("derived nonempty", Derive<Guard<ReadonlyNonEmptyArray<number>>>(), pass, [...fail, hole, []]);
    const sparse = [
      Guard.array(maybe),
      Guard.readonlyArray(maybe),
      Derive<Guard<(number | undefined)[]>>(),
      Derive<Guard<readonly (number | undefined)[]>>(),
      Derive<Guard<ReadonlyNonEmptyArray<number | undefined>>>(),
    ];
    sparse.forEach((guard, i) => cases(`sparse ${i}`, guard, [hole, [undefined]], fail));
  });

  suite("tuples", () => {
    const hole  = ["a"];
    hole.length = 2;
    const pass  = [["a", 1]];
    const fail  = [null, {}, [], [1, "a"], ["a", "b"], ["a", 1, 2]];
    const empty = [Guard.tuple(), Derive<Guard<[]>>(), Derive<Guard<readonly []>>()];
    empty.forEach((guard, i) => cases(`empty ${i}`, guard, [[]], [null, [1]]));
    const fixed = [
      Guard.tuple(Guard.string, Guard.number),
      deriveTuple<[string, number]>([Guard.string, Guard.number]),
      Derive<Guard<[string, number]>>(),
      Derive<Guard<readonly [string, number]>>(),
    ];
    fixed.forEach((guard, i) => {
      cases(`fixed ${i}`, guard, pass, [...fail, hole]);
      cases(`short ${i}`, guard, [], [["a"]]);
    });
    const defined  = [...pass, ["a", undefined], hole];
    const optional = [
      exact<[string, number?]>()(Derive<Guard<[string, number?]>>()),
      exact<readonly [string, number?]>()(Derive<Guard<readonly [string, number?]>>()),
    ];
    optional.forEach((guard, i) => cases(`optional ${i}`, guard, [...defined, ["a"]], fail));
    const required = [
      Guard.tuple(Guard.string, Guard.union(Guard.number, Guard.undefined)),
      Derive<Guard<[string, number | undefined]>>(),
      Derive<Guard<readonly [string, number | undefined]>>(),
    ];
    required.forEach((guard, i) => cases(`required ${i}`, guard, defined, [...fail, ["a"]]));
  });

  suite("validation", () => {
    /** @@ implicit local */
    const positive = Validation((n: number) => n > 0, "positive");
    /** @@ implicit local */
    const even = Validation((n: number) => n % 2 === 0, "even");
    type Positive = Brand.Type<typeof positive>;
    type PositiveEven = Positive & Brand.Type<typeof even>;
    const zero = Guard.validation(Guard.number);
    const one  = Guard.validation(Guard.number, positive);
    const two  = Guard.validation(Guard.number, positive, even);
    cases("zero", exact<number>()(zero), [-1, 0, 1], ["1"]);
    cases("one", exact<Positive>()(one), [1], [-1, "1"]);
    cases("derived one", Derive<Guard<Positive>>(), [1], [-1, "1"]);
    cases("two", exact<PositiveEven>()(two), [2], [-2, 1, "2"]);
    cases("derived two", Derive<Guard<PositiveEven>>(), [2], [-2, 1, "2"]);
    const literal = Guard.validation(Guard.literal(2), positive);
    const chained = Guard.validation(one, even);
    cases("literal base", exact<2 & Positive>()(literal), [2], [1, "2"]);
    cases("chained", exact<PositiveEven>()(chained), [2], [-2, 1, "2"]);
    test("derived validation skips an invalid base", () => {
      let calls = 0;
      /** @@ implicit local */
      const counted = Validation((n: number) => {
        calls++;
        return n > 0;
      }, "counted");
      const guard = Derive<Guard<Brand.Type<typeof counted>>>();
      return [guard.is("2"), calls, guard.is(2), calls].assert(deepEqualTo([false, 0, true, 1]));
    });
    test("stops at the first failure", () => {
      let first   = 0;
      let second  = 0;
      const guard = Guard.validation(
        Guard.number,
        Validation((n: number) => {
          first++;
          return n > 0;
        }, "positive"),
        Validation((n: number) => {
          second++;
          return n % 2 === 0;
        }, "even"),
      );
      return [guard.is("2"), guard.is(-2), guard.is(1), guard.is(2), first, second].assert(
        deepEqualTo([false, false, false, true, 3, 2]),
      );
    });
  });
});
