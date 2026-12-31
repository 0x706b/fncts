import type { HasCapture, IsValidCapturePattern, Selections } from "@fncts/pattern/internal/captures";
import type { OptionalPattern, SelectNamedPattern, WildcardPattern } from "@fncts/pattern/Pattern";
import type { PatternMatcher, PreparedPattern } from "@fncts/pattern/PatternMatcher";

import { InvalidPatternError } from "@fncts/pattern/errors";
import { isMatching, match } from "@fncts/pattern/Match";
import { P, PatternNodeSymbol } from "@fncts/pattern/Pattern";
import {
  deriveNot,
  deriveObject,
  deriveSelectNamed,
  deriveTuple,
  deriveUnion,
  wildcardMatcher,
} from "@fncts/pattern/PatternMatcher";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

interface RecursiveOptional extends OptionalPattern<RecursiveOptional> {}

type _RecursiveCaptureIsUnresolved = Assert<Equal<HasCapture<RecursiveOptional>, true>>;
type _RecursiveCaptureIsRejected = Assert<Equal<IsValidCapturePattern<RecursiveOptional>, never>>;
type _RecursiveSelectionsAreRejected = Assert<Equal<Selections<number, RecursiveOptional>, never>>;

type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type WideCapturePattern = {
  readonly [K in `k${0 | 1 | 2 | 3}${Digit}` | "extra"]: SelectNamedPattern<K, WildcardPattern>;
};
type _UnresolvedKeysAreRejected = Assert<Equal<IsValidCapturePattern<WideCapturePattern>, never>>;
type SupportedWidePattern = Pick<WideCapturePattern, `k${0 | 1}${Digit}` | "extra">;
type SupportedWideInput = { readonly [K in keyof SupportedWidePattern]: number };
type _WideCapturesArePreserved = Assert<
  Equal<Selections<SupportedWideInput, SupportedWidePattern>, SupportedWideInput>
>;

function expectInvalidCapture(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch (err) {
    return err instanceof InvalidPatternError && err.category === "InvalidCapture";
  }
}

// Never-invoked compile-time negative capture fixtures
function _negativeCaptureFixtures(wideName: string, unionName: "a" | "b") {
  // Mixed named and anonymous modes
  // @ts-expect-error cannot mix named and anonymous captures
  isMatching({ a: P.select("x"), b: P.select() }, { a: 1, b: 2 });

  // Duplicate capture names on one successful path
  // @ts-expect-error duplicate capture name "x"
  isMatching({ a: P.select("x"), b: P.select("x") }, { a: 1, b: 2 });

  // Multiple anonymous sites on one successful path
  // @ts-expect-error multiple anonymous captures on one path
  isMatching([P.select(), P.select()], [1, 2]);

  // Capture beneath P.not
  // @ts-expect-error capture beneath not is forbidden
  isMatching(P.not(P.select("x")), 1);

  const deepCapture = P.optional(
    P.optional(P.optional(P.optional(P.optional(P.optional(P.optional(P.optional(P.select("deep")))))))),
  );
  // @ts-expect-error captures beneath not remain forbidden beyond the coverage depth
  isMatching(P.not(deepCapture), 1);

  // Widened capture name
  // @ts-expect-error widened string capture name is forbidden
  P.select(wideName);

  // Union capture name
  // @ts-expect-error union capture name is forbidden
  P.select(unionName);

  // Union alternatives with different capture names
  // @ts-expect-error union alternatives have different capture names
  isMatching(P.union({ a: P.select("x") }, { b: P.select("y") }), { a: 1 });

  // Union alternatives with different modes
  // @ts-expect-error union alternatives have different capture modes
  isMatching(P.union({ a: P.select("x") }, { b: P.select() }), { a: 1 });

  // Union alternatives with different array collection depths
  // @ts-expect-error union alternatives have different collection depths
  isMatching(P.union(P.array(P.select("x")), P.select("x")), [1]);
}

suite("capture shape preparation and validation", () => {
  test("permits repeated capture site through array and compatible union alternatives", () =>
    isMatching(P.array(P.select("item", P.number)), []).assert(isTrue) &&
    isMatching(P.array(P.select("item", P.number)), [1, 2]).assert(isTrue) &&
    isMatching(P.union({ kind: "num", v: P.select("v", P.number) }, { kind: "str", v: P.select("v", P.string) }), {
      kind: "str",
      v: "hi",
    }).assert(isTrue));

  test("runtime validation rejects invalid capture shapes bypassing static checks", () => {
    const namedX     = { [PatternNodeSymbol]: "SelectNamed" as const, name: "x" as const, pattern: P._ };
    const anon       = { [PatternNodeSymbol]: "SelectAnonymous" as const, pattern: P._ };
    const selMatcher = deriveSelectNamed<typeof namedX>(wildcardMatcher) as PatternMatcher<any>;
    const anonMatcher: PatternMatcher<any> = {
      prepare: (): PreparedPattern => ({
        captures: { mode: "anonymous", arrayDepth: 0 },
        test: () => ({ matched: true, selections: undefined }),
      }),
    };

    return (
      // Mixed named and anonymous
      expectInvalidCapture(() =>
        (deriveObject({ a: selMatcher, b: anonMatcher }) as PatternMatcher<any>).prepare(
          { a: namedX, b: anon },
          new WeakSet(),
        ),
      ).assert(isTrue) &&
      // Duplicate names
      expectInvalidCapture(() =>
        (deriveObject({ a: selMatcher, b: selMatcher }) as PatternMatcher<any>).prepare(
          { a: namedX, b: namedX },
          new WeakSet(),
        ),
      ).assert(isTrue) &&
      // Multiple anonymous
      expectInvalidCapture(() =>
        ((deriveTuple as any)([anonMatcher, anonMatcher]) as PatternMatcher<any>).prepare([anon, anon], new WeakSet()),
      ).assert(isTrue) &&
      // Capture under not
      expectInvalidCapture(() =>
        (deriveNot<any>(selMatcher) as PatternMatcher<any>).prepare(P.not(namedX), new WeakSet()),
      ).assert(isTrue) &&
      // Mismatched union shapes
      expectInvalidCapture(() =>
        (deriveUnion<any>([selMatcher, anonMatcher] as any) as PatternMatcher<any>).prepare(
          { [PatternNodeSymbol]: "Union", patterns: [namedX, anon] },
          new WeakSet(),
        ),
      ).assert(isTrue)
    );
  });

  suite("transactional selection evaluation", () => {
    test("named and anonymous whole and filtered selections", () => {
      const namedWhole = { a: 1, b: "ok" }.match
        .with({ a: P.select("a"), b: P.select("b", P.string) }, (sel, whole) => {
          type _Sel = Assert<Equal<typeof sel, { readonly a: number; readonly b: string }>>;
          type _Whole = Assert<Equal<typeof whole, { a: number; b: string }>>;
          return { sel, whole };
        })
        .otherwise(() => undefined);
      const anonWhole = { a: 1 }.match
        .with({ a: P.select() }, (sel, whole) => {
          type _Sel = Assert<Equal<typeof sel, number>>;
          return { sel, whole };
        })
        .otherwise(() => undefined);
      const anonFiltered = { a: "hi" }.match
        .with({ a: P.select(P.union("hi")) }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, "hi">>;
          return sel;
        })
        .otherwise(() => undefined);
      return (
        (namedWhole?.sel.a === 1).assert(isTrue) &&
        (namedWhole?.sel.b === "ok").assert(isTrue) &&
        (namedWhole?.whole.b === "ok").assert(isTrue) &&
        (anonWhole?.sel === 1).assert(isTrue) &&
        (anonFiltered === "hi").assert(isTrue)
      );
    });

    test("eight optional wrappers preserve the named capture handler convention", () => {
      const pattern = P.optional(
        P.optional(P.optional(P.optional(P.optional(P.optional(P.optional(P.optional(P.select("value", P.number)))))))),
      );
      const present = (42).match
        .with(pattern, (sel, whole) => {
          type _Sel = Assert<Equal<typeof sel, { readonly value: number | undefined }>>;
          type _Whole = Assert<Equal<typeof whole, number>>;
          return { sel, whole };
        })
        .otherwise(() => null);
      const skipped = match(undefined)
        .with(pattern, (sel, whole) => {
          type _Sel = Assert<Equal<typeof sel, { readonly value: undefined }>>;
          type _Whole = Assert<Equal<typeof whole, undefined>>;
          return { sel, whole };
        })
        .otherwise(() => null);
      return (
        (present?.sel.value === 42).assert(isTrue) &&
        (present?.whole === 42).assert(isTrue) &&
        (skipped !== null && Object.prototype.hasOwnProperty.call(skipped.sel, "value")).assert(isTrue) &&
        (skipped?.sel.value === undefined).assert(isTrue) &&
        (skipped?.whole === undefined).assert(isTrue)
      );
    });

    test("unknown object fields retain filtered and unfiltered capture types", () => {
      const named = match({ n: 42, value: "actual" } as unknown)
        .with({ n: P.select("n", P.number), value: P.select("value") }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly n: number; readonly value: unknown }>>;
          return sel;
        })
        .otherwise(() => null);
      const anonymous = match({ n: 42 } as unknown)
        .with({ n: P.select(P.number) }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, number>>;
          return sel;
        })
        .otherwise(() => null);
      const unfiltered = match({ value: "actual" } as unknown)
        .with({ value: P.select() }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, unknown>>;
          return { value: sel };
        })
        .otherwise(() => null);
      return (
        (named?.n === 42).assert(isTrue) &&
        (named?.value === "actual").assert(isTrue) &&
        (anonymous === 42).assert(isTrue) &&
        (unfiltered?.value === "actual").assert(isTrue)
      );
    });

    test("undeclared object fields can contain named and anonymous selected values", () => {
      const input: { known: boolean } = { known: true, ...{ n: 42, value: "actual" } };
      const named                     = input.match
        .with({ n: P.select("n", P.number), value: P.select("value") }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly n: number; readonly value: unknown }>>;
          return sel;
        })
        .otherwise(() => null);
      const anonymous = input.match
        .with({ n: P.select(P.number) }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, number>>;
          return sel;
        })
        .otherwise(() => null);
      const unfiltered = input.match
        .with({ value: P.select() }, (sel) => {
          type _Sel = Assert<Equal<typeof sel, unknown>>;
          return { value: sel };
        })
        .otherwise(() => null);
      return (
        (named?.n === 42).assert(isTrue) &&
        (named?.value === "actual").assert(isTrue) &&
        (anonymous === 42).assert(isTrue) &&
        (unfiltered?.value === "actual").assert(isTrue)
      );
    });

    test("nested object, tuple, empty array, and nested array captures", () => {
      const emptyRes = ([] as number[]).match
        .with(P.array(P.select("n", P.number)), (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly n: readonly number[] }>>;
          return sel;
        })
        .otherwise(() => undefined);
      const nestedRes = [[1, 2], [], [3]].match
        .with(P.array(P.array(P.select("n", P.number))), (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly n: readonly (readonly number[])[] }>>;
          return sel;
        })
        .otherwise(() => undefined);
      const tupleRes = ([{ k: "a" }, 42] as const).match
        .with([{ k: P.select("k") }, P.select("v")], (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly k: "a"; readonly v: 42 }>>;
          return sel;
        })
        .otherwise(() => undefined);
      return (
        emptyRes!.n.assert(deepEqualTo([])) &&
        nestedRes!.n.assert(deepEqualTo([[1, 2], [], [3]])) &&
        (tupleRes!.k === "a").assert(isTrue) &&
        (tupleRes!.v === 42).assert(isTrue)
      );
    });

    test("skipped optional captures produce undefined including wrapped arrays", () => {
      const pat       = { items: P.optional(P.array(P.select("items", P.number))) };
      const absentRes = ({} as { items?: number[] }).match
        .with(pat, (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly items: readonly number[] | undefined }>>;
          return sel;
        })
        .otherwise(() => null);
      const undefRes   = { items: undefined }.match.with(pat, (sel) => sel).otherwise(() => null);
      const presentRes = { items: [1, 2] }.match.with(pat, (sel) => sel).otherwise(() => null);
      return (
        (
          absentRes !== null &&
          Object.prototype.hasOwnProperty.call(absentRes, "items") &&
          absentRes.items === undefined
        ).assert(isTrue) &&
        (
          undefRes !== null &&
          Object.prototype.hasOwnProperty.call(undefRes, "items") &&
          undefRes.items === undefined
        ).assert(isTrue) &&
        presentRes!.items!.assert(deepEqualTo([1, 2]))
      );
    });

    test("compatible union alternatives with different value types", () => {
      const pat = P.union({ kind: "num", v: P.select("v", P.number) }, { kind: "str", v: P.select("v", P.string) });
      type Input = { kind: "num"; v: number } | { kind: "str"; v: string };
      const r1 = ({ kind: "num", v: 7 } as Input).match
        .with(pat, (sel) => {
          type _Sel = Assert<Equal<typeof sel, { readonly v: number } | { readonly v: string }>>;
          return sel.v;
        })
        .otherwise(() => null);
      const r2 = ({ kind: "str", v: "hi" } as Input).match.with(pat, (sel) => sel.v).otherwise(() => null);
      return (r1 === 7).assert(isTrue) && (r2 === "hi").assert(isTrue);
    });

    test("failed union, intersection, and branch attempts do not leak captures", () => {
      const unionPat = P.union({ a: P.select("x"), b: 1 }, { a: P.select("x"), b: 2 });
      const uRes     = { a: 99, b: 2 }.match.with(unionPat, (sel) => sel.x).otherwise(() => -1);
      const interPat = P.intersection({ a: P.select("x") }, { b: 999 });
      const b1       = { a: 1, b: 2 }.match.with(interPat, (sel) => sel);
      const b2       = b1.with({ a: P.select("y") }, (sel) => sel.y);
      const iRes     = b2.otherwise(() => -1);
      return (uRes === 99).assert(isTrue) && (iRes === 1).assert(isTrue);
    });

    test("named capture records have null prototype, fresh identity, and handle special keys as data", () => {
      const pat = {
        p: P.select("__proto__"),
        c: P.select("constructor"),
        t: P.select("toString"),
      };
      const builder = { p: "protoVal", c: "ctorVal", t: "strVal" }.match.with(pat, (sel) => sel);
      const rec1    = builder.otherwise(() => undefined)!;
      const rec2    = builder.otherwise(() => undefined)!;
      return (
        (rec1 !== rec2).assert(isTrue) &&
        (Object.getPrototypeOf(rec1) === null).assert(isTrue) &&
        Object.prototype.hasOwnProperty.call(rec1, "__proto__").assert(isTrue) &&
        (rec1["__proto__"] === "protoVal").assert(isTrue) &&
        (rec1["constructor"] === "ctorVal").assert(isTrue) &&
        (rec1["toString"] === "strVal").assert(isTrue)
      );
    });

    test("sparse tuple misses element capture while dense tuple captures undefined and narrows whole", () => {
      const proto  = Object.assign(Object.create(Array.prototype), { 0: "text" });
      const sparse = new Array(1);
      Object.setPrototypeOf(sparse, proto);
      const missed = (sparse as unknown[]).match
        .with([P.select("element", undefined)], (sel, whole) => ({ sel, whole }))
        .otherwise(() => undefined);

      const denseInput: [number | undefined] = [undefined];
      const matched = denseInput.match
        .with([P.select("element", undefined)], (sel, whole) => {
          type _Sel = Assert<Equal<typeof sel, { readonly element: undefined }>>;
          type _Whole = Assert<Equal<typeof whole, [undefined]>>;
          return {
            element: sel.element,
            indexed: whole[0],
          };
        })
        .otherwise(() => undefined);

      type _NoUndefCapture = Assert<
        Equal<Selections<[number], readonly [SelectNamedPattern<"element", undefined>]>, never>
      >;

      return (
        (missed === undefined).assert(isTrue) &&
        (matched !== undefined && matched.element === undefined && matched.indexed === undefined).assert(isTrue)
      );
    });
  });
});
