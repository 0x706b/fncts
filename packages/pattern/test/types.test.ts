import type { Selections } from "@fncts/pattern/internal/captures";
import type {
  BoundedProduct,
  BoundedUnionToTuple,
  EmptyRemaining,
  ExpandCutoff,
  ExpandFiniteCases,
  InitialRemaining,
  IsExhausted,
  ProjectRemaining,
  SubtractRemaining,
  UnresolvedRemaining,
} from "@fncts/pattern/internal/coverage";
import type { Possible } from "@fncts/pattern/internal/types";
import type { Match } from "@fncts/pattern/Match";
import type {
  ArrayPattern,
  NotPattern,
  OptionalPattern,
  PatternNodeSymbol,
  PrimitivePattern,
  SelectNamedPattern,
  TypePattern,
  WhenPattern,
  WildcardPattern,
} from "@fncts/pattern/Pattern";
import type { PatternMatcher, PreparedPattern } from "@fncts/pattern/PatternMatcher";

import { InvalidPatternError, NonExhaustiveMatchError } from "@fncts/pattern/errors";
import { match } from "@fncts/pattern/Match";
import { P } from "@fncts/pattern/Pattern";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type _UniqueMarkerRejectsPlainObject = [
  Assert<Equal<{ readonly kind: "Wildcard" } extends WildcardPattern ? true : false, false>>,
  Assert<Equal<{ readonly [PatternNodeSymbol]: "Wildcard" } extends WildcardPattern ? true : false, true>>,
  Assert<
    Equal<
      Equal<
        Match<number, InitialRemaining<number>, never, "value">,
        Match<number, InitialRemaining<number>, never, "function">
      >,
      false
    >
  >,
  Assert<Equal<ProjectRemaining<EmptyRemaining>, never>>,
  Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<{ a: 1 }>, WildcardPattern>>, true>>,
  Assert<Equal<ProjectRemaining<SubtractRemaining<InitialRemaining<{ a: 1 }>, WildcardPattern>>, never>>,
];

// ---- Task 1.4 bounded analysis fixtures ----

// Depth boundaries: root object = level 1, nested objects increment up to 8; level 9 cuts off.
type Depth7 = { a: { b: { c: { d: { e: { f: { g: "x" | "y" } } } } } } };
type Depth8 = { a: { b: { c: { d: { e: { f: { g: { h: "x" | "y" } } } } } } } };
type Depth9 = { a: { b: { c: { d: { e: { f: { g: { h: { i: "x" } } } } } } } } };

type _DepthBoundaries = [
  Assert<Equal<ExpandFiniteCases<Depth7>["ok"], true>>,
  Assert<Equal<ExpandFiniteCases<Depth8>["ok"], true>>,
  Assert<Equal<ExpandFiniteCases<Depth9>, ExpandCutoff>>,
];

// Case count boundaries: 63 ok, 64 ok, 65 cuts off without uncontrolled instantiation.
type U8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type U9 = U8 | 8;
type U7 = 0 | 1 | 2 | 3 | 4 | 5 | 6;
type U63 = `a${U7}` | `b${U7}` | `c${U7}` | `d${U7}` | `e${U7}` | `f${U7}` | `g${U7}` | `h${U7}` | `i${U7}`;
type U64 = U63 | "z64";
type U65 = U64 | "z65";

type T8 = [0, 1, 2, 3, 4, 5, 6, 7];
type T9 = [0, 1, 2, 3, 4, 5, 6, 7, 8];
type T7 = [0, 1, 2, 3, 4, 5, 6];

type _UnionBoundaries = [
  Assert<Equal<BoundedUnionToTuple<U63>["ok"], true>>,
  Assert<Equal<BoundedUnionToTuple<U64>["ok"], true>>,
  Assert<Equal<BoundedUnionToTuple<U65>, ExpandCutoff>>,
  Assert<Equal<ExpandFiniteCases<U63>["ok"], true>>,
  Assert<Equal<ExpandFiniteCases<U64>["ok"], true>>,
  Assert<Equal<ExpandFiniteCases<U65>, ExpandCutoff>>,
];

type _ProductBoundaries = [
  // 7 x 9 = 63 ok
  Assert<Equal<BoundedProduct<T7, T9>["ok"], true>>,
  // 8 x 8 = 64 ok
  Assert<Equal<BoundedProduct<T8, T8>["ok"], true>>,
  // 8 x 9 = 72 cutoff
  Assert<Equal<BoundedProduct<T8, T9>, ExpandCutoff>>,
  // Object and dense tuple Cartesian products: 8 x 8 = 64 ok, 8 x 9 = 72 cutoff
  Assert<Equal<ExpandFiniteCases<{ x: U8; y: U8 }>["ok"], true>>,
  Assert<Equal<ExpandFiniteCases<{ x: U8; y: U9 }>, ExpandCutoff>>,
  Assert<Equal<ExpandFiniteCases<[U8, U8]>["ok"], true>>,
  Assert<Equal<ExpandFiniteCases<[U8, U9]>, ExpandCutoff>>,
];

// Cutoff preserves unresolved remainder; a following wildcard discharges it to Empty.
type _AfterCutoff = SubtractRemaining<InitialRemaining<Depth9>, Depth9>;
type _WildcardAfterCutoff = SubtractRemaining<_AfterCutoff, WildcardPattern>;

type _CutoffWildcardFixtures = [
  Assert<Equal<_AfterCutoff, UnresolvedRemaining<Depth9>>>,
  Assert<Equal<ProjectRemaining<_AfterCutoff>, Depth9>>,
  Assert<Equal<IsExhausted<_AfterCutoff>, false>>,
  Assert<Equal<_WildcardAfterCutoff, EmptyRemaining>>,
  Assert<Equal<IsExhausted<_WildcardAfterCutoff>, true>>,
  Assert<Equal<ProjectRemaining<_WildcardAfterCutoff>, never>>,
];

// Dense fixed tuple combinations exhaust cleanly.
type Pair = ["a" | "b", 0 | 1];
type _AfterDense1 = SubtractRemaining<InitialRemaining<Pair>, readonly ["a", 0]>;
type _AfterDense2 = SubtractRemaining<_AfterDense1, readonly ["a", 1]>;
type _AfterDense3 = SubtractRemaining<_AfterDense2, readonly ["b", 0]>;
type _AfterDense4 = SubtractRemaining<_AfterDense3, readonly ["b", 1]>;

type _DenseTupleCoverage = [
  Assert<Equal<IsExhausted<_AfterDense3>, false>>,
  Assert<Equal<ProjectRemaining<_AfterDense3>, Pair>>,
  Assert<Equal<IsExhausted<_AfterDense4>, true>>,
  Assert<Equal<ProjectRemaining<_AfterDense4>, never>>,
];

// ---- Task 4.1 Possible<I, P> narrowing fixtures ----
type EventUnion =
  { readonly kind: "text"; readonly value: string } | { readonly kind: "count"; readonly value: number };

type _PossibleFixtures = [
  // Outer union correlation + readonly preservation
  Assert<Equal<Possible<EventUnion, { kind: "text" }>, { readonly kind: "text"; readonly value: string }>>,
  // Primitives & unknown
  Assert<Equal<Possible<string | number, PrimitivePattern<"string">>, string>>,
  Assert<Equal<Possible<unknown, PrimitivePattern<"number">>, number>>,
  Assert<Equal<Possible<string | number | null, PrimitivePattern<"nonNullable">>, string | number>>,
  // Select is transparent to Possible
  Assert<Equal<Possible<{ a: 1; b: string }, { a: SelectNamedPattern<"a", 1> }>, { a: 1; b: string }>>,
  // Not excludes certified literal only, NEVER opaque WhenPattern or TypePattern
  Assert<Equal<Possible<"a" | "b", NotPattern<"a">>, "b">>,
  Assert<Equal<Possible<"a" | "b", NotPattern<TypePattern<"a">>>, "a" | "b">>,
  Assert<Equal<Possible<"a" | "b", NotPattern<WhenPattern<"a" | "b", "a", true>>>, "a" | "b">>,
  // Widened primitive literal does NOT exclude union members under Not
  Assert<Equal<Possible<"a" | "b", NotPattern<string>>, "a" | "b">>,
  // Dense container typing: sparse arrays/tuples are excluded, so elements narrow directly
  Assert<Equal<Possible<[number], readonly [undefined]>, never>>,
  Assert<Equal<Possible<[number | undefined], readonly [undefined]>, [undefined]>>,
  Assert<Equal<Possible<[number], readonly [SelectNamedPattern<"el", undefined>]>, never>>,
  Assert<Equal<Possible<[number | undefined], readonly [SelectNamedPattern<"el", undefined>]>, [undefined]>>,
  Assert<Equal<Possible<unknown, readonly [undefined]>, [undefined]>>,
  Assert<Equal<Possible<readonly number[], ArrayPattern<undefined>>, readonly never[]>>,
  Assert<Equal<Possible<readonly (number | undefined)[], ArrayPattern<undefined>>, readonly undefined[]>>,
  Assert<Equal<Possible<unknown, ArrayPattern<undefined>>, readonly undefined[]>>,
  // When subpattern CANNOT accept undefined, element narrows soundly
  Assert<Equal<Possible<[string | number], readonly [PrimitivePattern<"string">]>, [string]>>,
  Assert<Equal<Possible<readonly (string | number)[], ArrayPattern<PrimitivePattern<"number">>>, readonly number[]>>,
  // Optional
  Assert<Equal<Possible<string | undefined, OptionalPattern<"ok">>, "ok" | undefined>>,
];

// ---- Task 4.2 Selections<I, P> fixtures ----
type _SelectionFixtures = [
  // Dense element and whole-container captures
  Assert<Equal<Selections<[number], readonly [SelectNamedPattern<"element", undefined>]>, never>>,
  Assert<
    Equal<
      Selections<[number | undefined], readonly [SelectNamedPattern<"element", undefined>]>,
      { readonly element: undefined }
    >
  >,
  Assert<
    Equal<Selections<[number], SelectNamedPattern<"whole", readonly [SelectNamedPattern<"element", undefined>]>>, never>
  >,
  Assert<
    Equal<
      Selections<
        [number | undefined],
        SelectNamedPattern<"whole", readonly [SelectNamedPattern<"element", undefined>]>
      >,
      { readonly whole: [undefined]; readonly element: undefined }
    >
  >,
  Assert<
    Equal<
      Selections<unknown, SelectNamedPattern<"whole", readonly [SelectNamedPattern<"element", undefined>]>>,
      { readonly whole: [undefined]; readonly element: undefined }
    >
  >,
  // Outer union correlation preserved in named capture record
  Assert<
    Equal<
      Selections<
        EventUnion,
        { kind: SelectNamedPattern<"k", WildcardPattern>; value: SelectNamedPattern<"v", WildcardPattern> }
      >,
      { readonly k: "text"; readonly v: string } | { readonly k: "count"; readonly v: number }
    >
  >,
  // Nested array capture preserves nested array boundaries
  Assert<
    Equal<
      Selections<number[][], ArrayPattern<ArrayPattern<SelectNamedPattern<"n", PrimitivePattern<"number">>>>>,
      { readonly n: readonly (readonly number[])[] }
    >
  >,
  // Optional wraps capture with undefined
  Assert<
    Equal<
      Selections<
        { x?: number[] },
        { x: OptionalPattern<ArrayPattern<SelectNamedPattern<"xs", PrimitivePattern<"number">>>> }
      >,
      { readonly xs: readonly number[] | undefined }
    >
  >,
];

// ---- Task 5.1 optional-presence, recursive, open, and array expansion fixtures ----
type U6 = 0 | 1 | 2 | 3 | 4 | 5;
type RecNode = { readonly next?: RecNode; readonly value: "a" | "b" };

function _genericRemainCheck<T extends string, U>() {
  type _GenNotExhausted = Assert<Equal<IsExhausted<UnresolvedRemaining<U>>, false>>;
  type _GenProjects = Assert<Equal<ProjectRemaining<UnresolvedRemaining<T>>, T>>;
  type _WidenedStrNotExhausted = Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<string>, "a">>, false>>;
}

type _OptionalAndOpenBoundaries = [
  // { a?: U6; b?: U6 } has 8 (6 values + undefined + AbsentField) x 8 = 64 cases -> OK
  Assert<Equal<ExpandFiniteCases<{ a?: U6; b?: U6 }>["ok"], true>>,
  // { a?: U7; b?: U7 } has 9 x 9 = 81 cases -> cutoff
  Assert<Equal<ExpandFiniteCases<{ a?: U7; b?: U7 }>, ExpandCutoff>>,
  // Single optional field expands to 4 distinct cells: "a", "b", undefined, AbsentField
  Assert<
    Equal<
      ExpandFiniteCases<{ x?: "a" | "b" }> extends { ok: true; items: infer Items extends readonly unknown[] }
        ? Items["length"]
        : never,
      4
    >
  >,
  // Recursive type hits depth limit cleanly (no TS2589)
  Assert<Equal<ExpandFiniteCases<RecNode>, ExpandCutoff>>,
  // Open index-signature type cuts off
  Assert<Equal<ExpandFiniteCases<{ [k: string]: number }>, ExpandCutoff>>,
  // any and unknown cut off
  Assert<Equal<ExpandFiniteCases<any>, ExpandCutoff>>,
  Assert<Equal<ExpandFiniteCases<unknown>, ExpandCutoff>>,
];

// ---- Task 5.2 classification & subtraction fixtures ----

// Nested object cross-product: 4 branches exhaust, 3 do not.
type XY = { readonly x: "a" | "b"; readonly y: 0 | 1 };
type _XY1 = SubtractRemaining<InitialRemaining<XY>, { x: "a"; y: 0 }>;
type _XY2 = SubtractRemaining<_XY1, { x: "a"; y: 1 }>;
type _XY3 = SubtractRemaining<_XY2, { x: "b"; y: 0 }>;
type _XY4 = SubtractRemaining<_XY3, { x: "b"; y: 1 }>;

type _NestedCrossProduct = [
  Assert<Equal<IsExhausted<_XY3>, false>>,
  Assert<Equal<ProjectRemaining<_XY3>, XY>>,
  Assert<Equal<IsExhausted<_XY4>, true>>,
  Assert<Equal<ProjectRemaining<_XY4>, never>>,
];

// Outer union correlations
type Tagged = { readonly kind: "a"; readonly x: 0 | 1 } | { readonly kind: "b"; readonly y: boolean };
type _T1 = SubtractRemaining<InitialRemaining<Tagged>, { kind: "a"; x: 0 }>;
type _T2 = SubtractRemaining<_T1, { kind: "a"; x: 1 }>;
type _T3 = SubtractRemaining<_T2, { kind: "b"; y: true }>;
type _T4 = SubtractRemaining<_T3, { kind: "b"; y: false }>;

type _OuterCorrelation = [
  Assert<Equal<IsExhausted<_T2>, false>>,
  Assert<Equal<ProjectRemaining<_T2>, { readonly kind: "b"; readonly y: boolean }>>,
  Assert<Equal<IsExhausted<_T3>, false>>,
  Assert<Equal<IsExhausted<_T4>, true>>,
];

// Dense tuple example: covering all dense combinations exhausts Pair; omitting one does not.
type _D62_1 = SubtractRemaining<InitialRemaining<Pair>, readonly ["a", 0]>;
type _D62_2 = SubtractRemaining<_D62_1, readonly ["a", 1]>;
type _D62_3 = SubtractRemaining<_D62_2, readonly ["b", PrimitivePattern<"number">]>;
type _D62_Incomplete = SubtractRemaining<_D62_1, readonly ["b", PrimitivePattern<"number">]>;

type _D62TupleCoverage = [
  Assert<Equal<IsExhausted<_D62_Incomplete>, false>>,
  Assert<Equal<ProjectRemaining<_D62_Incomplete>, Pair>>,
  Assert<Equal<IsExhausted<_D62_3>, true>>,
  Assert<Equal<ProjectRemaining<_D62_3>, never>>,
];

// D6.2 optional absence negation: { x?: "a" | "b" } with { x: P.not("a") } and { x: "a" } does NOT exhaust.
type OptAB = { readonly x?: "a" | "b" };
type _Opt1 = SubtractRemaining<InitialRemaining<OptAB>, { x: NotPattern<"a"> }>;
type _Opt2 = SubtractRemaining<_Opt1, { x: "a" }>;
type _Opt3 = SubtractRemaining<_Opt2, {}>; // covers absent case too

type _OptAbsenceNegation = [
  Assert<Equal<IsExhausted<_Opt2>, false>>,
  Assert<Equal<ProjectRemaining<_Opt2>, OptAB>>,
  Assert<Equal<IsExhausted<_Opt3>, true>>,
];

// Widened/union literals, P.when, P.type, negated opaque checks do NOT prove coverage
type _ConservativeChecks = [
  Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<"a" | "b">, "a" | "b">>, false>>,
  Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<string>, string>>, false>>,
  Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<number>, TypePattern<number>>>, false>>,
  Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<number>, WhenPattern<number, number, true>>>, false>>,
  Assert<Equal<IsExhausted<SubtractRemaining<InitialRemaining<"a" | "b">, NotPattern<TypePattern<"a">>>>, false>>,
  Assert<
    Equal<
      IsExhausted<SubtractRemaining<InitialRemaining<"a" | "b">, NotPattern<WhenPattern<"a" | "b", "a", true>>>>,
      false
    >
  >,
];

type Exhausts<I, Pat> = IsExhausted<SubtractRemaining<InitialRemaining<I>, Pat>>;
type _OverlapChecks = [
  Assert<Equal<Exhausts<string, NotPattern<"a">>, false>>,
  Assert<Equal<Exhausts<`id-${number}`, `id-${number}`>, false>>,
  Assert<Equal<Exhausts<{ kind: "a" }, NotPattern<{ extra: 1 }>>, false>>,
  Assert<Equal<Exhausts<{ kind: "a" }, { extra: OptionalPattern<1> }>, false>>,
  Assert<Equal<Exhausts<[], NotPattern<{}>>, false>>,
  Assert<Equal<Exhausts<[number?], readonly []>, false>>,
];

// ---- Task 5.3 terminal gating fixtures (never invoked) ----

function _directedCoverage(d7: Depth7, d8: Depth8, input: { kind: "a" | "b"; payload: unknown }) {
  const a = input.match.with({ kind: "a" }, () => 1);
  a.with({ kind: "b" }, () => 2).exhaustive();
  d7.match.with({ a: { b: { c: { d: { e: { f: { g: P.string } } } } } } }, () => 1).exhaustive();
  d8.match.with({ a: { b: { c: { d: { e: { f: { g: { h: P.optional(P.string) } } } } } } } }, () => 1).exhaustive();
}
function _negativeExhaustiveFixtures(xy: XY, pair: Pair, opt: OptAB, n: number, d9: Depth9, u65: U65) {
  // @ts-expect-error an extra argument cannot certify an incomplete match
  n.match.exhaustive(n);
  // @ts-expect-error zero is a possible number
  n.match.with(P.not(0), () => 1).exhaustive();

  // Incomplete cross-product
  const xy3 = xy.match
    .with({ x: "a", y: 0 }, () => 1)
    .with({ x: "a", y: 1 }, () => 2)
    .with({ x: "b", y: 0 }, () => 3);
  // @ts-expect-error incomplete cross-product
  xy3.exhaustive();
  const xy4 = xy3.with({ x: "b", y: 1 }, () => 4);
  xy4.exhaustive();

  // Dense tuple coverage
  const pIncomplete = pair.match.with(["a", 0] as const, () => 1).with(["b", P.number] as const, () => 3);
  // @ts-expect-error incomplete dense tuple leaves ["a", 1] uncovered
  pIncomplete.exhaustive();
  const p3 = pair.match
    .with(["a", 0] as const, () => 1)
    .with(["a", 1] as const, () => 2)
    .with(["b", P.number] as const, () => 3);
  p3.exhaustive();

  // Absent-field negation
  const o2 = opt.match.with({ x: P.not("a") }, () => 1).with({ x: "a" }, () => 2);
  // @ts-expect-error absent optional field remains uncovered
  o2.exhaustive();
  o2.otherwise((rest) => {
    type _Rest = Assert<Equal<typeof rest, OptAB>>;
    return 0;
  });

  // Rejecting guard and negated guard
  const g1 = n.match.with(P.type<number>(), () => 1);
  // @ts-expect-error type guard does not prove coverage
  g1.exhaustive();
  const g2 = n.match.with(P.not(P.type<number>()), () => 1);
  // @ts-expect-error negated guard does not prove coverage
  g2.exhaustive();

  // Builder when() does not shrink coverage
  const w1 = n.match.when(
    (x): x is number => typeof x === "number",
    () => 1,
  );
  // @ts-expect-error when() does not shrink remaining coverage
  w1.exhaustive();

  // Depth cutoff and case-count cutoff
  const d9b = d9.match.with({ a: { b: { c: { d: { e: { f: { g: { h: { i: "x" } } } } } } } } }, () => 1);
  // @ts-expect-error depth 9 cutoff retains unresolved remainder
  d9b.exhaustive();
  // Wildcard after depth cutoff discharges remainder
  d9b.with(P._, () => 2).exhaustive();

  const u65b = match(u65).with("z65", () => 1);
  // @ts-expect-error >64 union cutoff retains unresolved remainder
  u65b.exhaustive();
  // Wildcard after >64 cutoff discharges remainder
  u65b.with(P._, () => 2).exhaustive();
}

const _explicitMatcher: PatternMatcher<number> = {
  prepare: (pattern, _active): PreparedPattern => ({
    captures: { mode: "none" },
    test: (value, present) =>
      present && value === pattern ? { matched: true, selections: undefined } : { matched: false },
  }),
};

suite("pattern foundation contracts", () => {
  test("errors have fixed messages without serializing candidates", () => {
    const invalid       = new InvalidPatternError("UnsupportedShape");
    const nonExhaustive = new NonExhaustiveMatchError();
    return (
      invalid.name.assert(strictEqualTo("InvalidPatternError")) &&
      invalid.category.assert(strictEqualTo("UnsupportedShape")) &&
      nonExhaustive.name.assert(strictEqualTo("NonExhaustiveMatchError")) &&
      nonExhaustive.message.assert(strictEqualTo("Non-exhaustive pattern match"))
    );
  });

  test("explicit PatternMatcher satisfies protocol", () => {
    const prepared = _explicitMatcher.prepare(42, new WeakSet());
    return (
      prepared.test(42, true).matched.assert(isTrue) &&
      prepared.test(42, false).matched.assert(isFalse) &&
      prepared.test(41, true).matched.assert(isFalse)
    );
  });

  test("D6.2 absent-field negation throws NonExhaustiveMatchError for empty object at runtime", () => {
    const b1 = ({} as OptAB).match.with({ x: P.not("a") }, () => "not-a");
    const b2 = b1.with({ x: "a" }, () => "a");
    let caught: unknown;
    try {
      b2.run();
    } catch (err) {
      caught = err;
    }
    return (caught instanceof NonExhaustiveMatchError).assert(isTrue);
  });

  test("sparse tuple with inherited indices misses dense branches and fails runtime terminals", () => {
    const proto  = Object.assign(Object.create(Array.prototype), { 0: "a", 1: 0 });
    const sparse = new Array(2);
    Object.setPrototypeOf(sparse, proto);
    const b = (sparse as Pair).match
      .with(["a", 0] as const, () => "a0")
      .with(["a", 1] as const, () => "a1")
      .with(["b", P.number] as const, () => "bN");
    let caughtRun: unknown;
    try {
      b.run();
    } catch (err) {
      caughtRun = err;
    }
    let caughtExhaustive: unknown;
    try {
      b.exhaustive();
    } catch (err) {
      caughtExhaustive = err;
    }
    const fallback = b.otherwise(() => "fallback");
    return (
      (caughtRun instanceof NonExhaustiveMatchError).assert(isTrue) &&
      (caughtExhaustive instanceof NonExhaustiveMatchError).assert(isTrue) &&
      fallback.assert(strictEqualTo("fallback"))
    );
  });
});
