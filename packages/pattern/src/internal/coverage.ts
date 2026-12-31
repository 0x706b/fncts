import type { IsSingleLiteral, PrimitiveTypeOf } from "@fncts/pattern/internal/types";
import type {
  ArrayPattern,
  IntersectionPattern,
  NotPattern,
  OptionalPattern,
  PatternNode,
  PrimitivePattern,
  SelectAnonymousPattern,
  SelectNamedPattern,
  TypePattern,
  UnionPattern,
  WhenPattern,
  WildcardPattern,
} from "@fncts/pattern/Pattern/definition";

export type MaxDepth = 8;
export type MaxCases = 64;

export declare const AbsentFieldSymbol: unique symbol;
export interface AbsentField {
  readonly [AbsentFieldSymbol]: true;
}

export interface EmptyRemaining {
  readonly _tag: "Empty";
}

export interface UnresolvedRemaining<Original> {
  readonly _tag: "Unresolved";
  readonly original: Original;
}

export interface CaseCell<Source, Observation> {
  readonly source: Source;
  readonly observation: Observation;
}

export interface CasesRemaining<Items extends readonly CaseCell<any, any>[]> {
  readonly _tag: "Cases";
  readonly items: Items;
}

export type RemainingState<Original = unknown> =
  EmptyRemaining | UnresolvedRemaining<Original> | CasesRemaining<readonly CaseCell<any, any>[]>;

export type InitialRemaining<Input> = [Input] extends [never] ? EmptyRemaining : UnresolvedRemaining<Input>;

export type ProjectRemaining<State> = State extends EmptyRemaining
  ? never
  : State extends UnresolvedRemaining<infer Original>
    ? Original
    : State extends CasesRemaining<infer Items>
      ? Items[number]["source"]
      : never;

export type ExpandOk<Items extends readonly unknown[]> = {
  readonly ok: true;
  readonly items: Items;
};

export type ExpandCutoff = {
  readonly ok: false;
};

export type ExpandResult<Items extends readonly unknown[] = readonly unknown[]> = ExpandOk<Items> | ExpandCutoff;

type IsAny<T> = 0 extends 1 & T ? true : false;
type IsUnknown<T> = unknown extends T ? (IsAny<T> extends true ? false : true) : false;
type ExactEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (k: infer I) => void ? I : never;
type LastOfUnion<U> = UnionToIntersection<U extends unknown ? () => U : never> extends () => infer R ? R : never;

/**
 * Bounded union-to-tuple conversion. Stops BEFORE materializing a (Max + 1)th element.
 */
export type BoundedUnionToTuple<U, Max extends number = MaxCases, Acc extends readonly unknown[] = []> = [U] extends [
  never,
]
  ? ExpandOk<Acc>
  : Acc["length"] extends Max
    ? ExpandCutoff
    : [LastOfUnion<U>] extends [infer Last]
      ? BoundedUnionToTuple<Exclude<U, Last>, Max, [...Acc, Last]>
      : ExpandCutoff;

type BoundedPairWith<
  Item,
  Bs extends readonly unknown[],
  Max extends number,
  Acc extends readonly unknown[],
> = Bs extends readonly [infer BHead, ...infer BTail]
  ? Acc["length"] extends Max
    ? ExpandCutoff
    : BoundedPairWith<Item, BTail, Max, [...Acc, readonly [Item, BHead]]>
  : ExpandOk<Acc>;

/**
 * Bounded Cartesian product. Stops BEFORE materializing a (Max + 1)th element.
 */
export type BoundedProduct<
  A extends readonly unknown[],
  B extends readonly unknown[],
  Max extends number = MaxCases,
  Acc extends readonly unknown[] = [],
> = A extends readonly [infer AHead, ...infer ATail]
  ? BoundedPairWith<AHead, B, Max, Acc> extends infer Step
    ? Step extends ExpandOk<infer NextAcc>
      ? BoundedProduct<ATail, B, Max, NextAcc>
      : ExpandCutoff
    : ExpandCutoff
  : ExpandOk<Acc>;

type BoundedConcat<
  A extends readonly unknown[],
  B extends readonly unknown[],
  Max extends number,
> = B extends readonly [infer Head, ...infer Tail]
  ? A["length"] extends Max
    ? ExpandCutoff
    : BoundedConcat<[...A, Head], Tail, Max>
  : ExpandOk<A>;

type BoundedAppendTupleElem<
  PrefixTuples extends readonly (readonly unknown[])[],
  ElemValues extends readonly unknown[],
  Max extends number,
  Acc extends readonly (readonly unknown[])[] = [],
> = PrefixTuples extends readonly [
  infer PHead extends readonly unknown[],
  ...infer PTail extends readonly (readonly unknown[])[],
]
  ? BoundedAppendOnePrefix<PHead, ElemValues, Max, Acc> extends ExpandOk<
      infer NextAcc extends readonly (readonly unknown[])[]
    >
    ? BoundedAppendTupleElem<PTail, ElemValues, Max, NextAcc>
    : ExpandCutoff
  : ExpandOk<Acc>;

type BoundedAppendOnePrefix<
  Prefix extends readonly unknown[],
  ElemValues extends readonly unknown[],
  Max extends number,
  Acc extends readonly (readonly unknown[])[],
> = ElemValues extends readonly [infer EHead, ...infer ETail]
  ? Acc["length"] extends Max
    ? ExpandCutoff
    : BoundedAppendOnePrefix<Prefix, ETail, Max, [...Acc, readonly [...Prefix, EHead]]>
  : ExpandOk<Acc>;

type HasIndexSignature<T> = string extends keyof T
  ? true
  : number extends keyof T
    ? true
    : symbol extends keyof T
      ? true
      : false;

type IsPlainObjectType<T> =
  IsAny<T> extends true
    ? false
    : IsUnknown<T> extends true
      ? false
      : [T] extends [object]
        ? [T] extends [readonly unknown[]]
          ? false
          : [T] extends [(...args: any[]) => any]
            ? false
            : [T] extends [AbsentField]
              ? false
              : HasIndexSignature<T> extends true
                ? false
                : true
        : false;

type IsPlainObjectPattern<P> =
  IsAny<P> extends true
    ? false
    : IsUnknown<P> extends true
      ? false
      : [P] extends [PatternNode]
        ? false
        : [P] extends [object]
          ? [P] extends [readonly unknown[]]
            ? false
            : [P] extends [(...args: any[]) => any]
              ? false
              : [P] extends [AbsentField]
                ? false
                : HasIndexSignature<P> extends true
                  ? false
                  : true
          : false;

type IsOptionalKey<T, K extends keyof T> = {} extends Pick<T, K> ? true : false;
type IsFixedTuple<T> = [T] extends [readonly unknown[]] ? (number extends T["length"] ? false : true) : false;

// Keep unvisited fields opaque until a later branch tests them.
declare const deferred: unique symbol;
type Deferred<T> = { readonly [deferred]: T };

type Structural<P> =
  IsAny<P> extends true
    ? never
    : P extends
          | SelectNamedPattern<any, infer Inner>
          | SelectAnonymousPattern<infer Inner>
          | OptionalPattern<infer Inner>
          | NotPattern<infer Inner>
      ? Structural<Inner>
      : P extends UnionPattern<infer Ps> | IntersectionPattern<infer Ps>
        ? Structural<Ps[number]>
        : P;

type FieldPatterns<P, K> = P extends unknown ? (K extends keyof P ? P[K] : never) : never;
type ElementPatterns<P, K> = P extends ArrayPattern<infer Item> ? Item : FieldPatterns<P, K>;

type FocusField<T, P> = [P] extends [never]
  ? [T] extends [Deferred<unknown>]
    ? T
    : Deferred<T>
  : T extends Deferred<infer Original>
    ? Focus<Original, P>
    : Focus<T, P>;

type FocusTuple<T extends readonly unknown[], P> = {
  [K in keyof T]: FocusField<T[K], ElementPatterns<Structural<P>, K>>;
};

type Focus<T, P> =
  IsAny<T> extends true
    ? T
    : T extends AbsentField
      ? T
      : T extends readonly unknown[]
        ? FocusTuple<T, P>
        : IsPlainObjectType<T> extends true
          ? {
              [K in keyof T & PropertyKey]: FocusField<
                T[K] | (IsOptionalKey<T, K> extends true ? AbsentField : never),
                FieldPatterns<Structural<P>, K>
              >;
            }
          : T;

type ExpandTupleElements<
  T extends readonly unknown[],
  NextDepth extends readonly unknown[],
  Max extends number,
  Acc extends readonly (readonly unknown[])[] = readonly [readonly []],
> = T extends readonly [infer Head, ...infer Tail]
  ? ExpandObservation<Head, NextDepth, Max> extends ExpandOk<infer ElemObs>
    ? BoundedAppendTupleElem<Acc, ElemObs, Max> extends ExpandOk<infer NextAcc extends readonly (readonly unknown[])[]>
      ? ExpandTupleElements<Tail, NextDepth, Max, NextAcc>
      : ExpandCutoff
    : ExpandCutoff
  : ExpandOk<Acc>;

type BoundedAssignField<
  Objs extends readonly Record<PropertyKey, unknown>[],
  Key extends PropertyKey,
  Values extends readonly unknown[],
  Max extends number,
  Acc extends readonly Record<PropertyKey, unknown>[] = [],
> = Objs extends readonly [
  infer OHead extends Record<PropertyKey, unknown>,
  ...infer OTail extends readonly Record<PropertyKey, unknown>[],
]
  ? BoundedAssignOneObj<OHead, Key, Values, Max, Acc> extends ExpandOk<
      infer NextAcc extends readonly Record<PropertyKey, unknown>[]
    >
    ? BoundedAssignField<OTail, Key, Values, Max, NextAcc>
    : ExpandCutoff
  : ExpandOk<Acc>;

type BoundedAssignOneObj<
  Obj extends Record<PropertyKey, unknown>,
  Key extends PropertyKey,
  Values extends readonly unknown[],
  Max extends number,
  Acc extends readonly Record<PropertyKey, unknown>[],
> = Values extends readonly [infer VHead, ...infer VTail]
  ? Acc["length"] extends Max
    ? ExpandCutoff
    : BoundedAssignOneObj<
        Obj,
        Key,
        VTail,
        Max,
        [...Acc, { [K in keyof Obj | Key]: K extends Key ? VHead : Obj[K & keyof Obj] }]
      >
  : ExpandOk<Acc>;

type ExpandObjectFields<
  T,
  Keys extends readonly PropertyKey[],
  NextDepth extends readonly unknown[],
  Max extends number,
  Acc extends readonly Record<PropertyKey, unknown>[] = readonly [{}],
> = Keys extends readonly [infer K extends PropertyKey, ...infer Rest extends readonly PropertyKey[]]
  ? (K extends keyof T ? (IsOptionalKey<T, K> extends true ? T[K] | AbsentField : T[K]) : never) extends infer FieldType
    ? ExpandObservation<FieldType, NextDepth, Max> extends ExpandOk<infer FieldObs>
      ? BoundedAssignField<Acc, K, FieldObs, Max> extends ExpandOk<
          infer NextAcc extends readonly Record<PropertyKey, unknown>[]
        >
        ? ExpandObjectFields<T, Rest, NextDepth, Max, NextAcc>
        : ExpandCutoff
      : ExpandCutoff
    : ExpandCutoff
  : ExpandOk<Acc>;

type ExpandSingleObservation<M, Depth extends readonly unknown[], Max extends number> =
  IsAny<M> extends true
    ? ExpandCutoff
    : IsUnknown<M> extends true
      ? ExpandCutoff
      : [M] extends [Deferred<unknown>]
        ? ExpandOk<readonly [M]>
        : [M] extends [AbsentField]
          ? ExpandOk<readonly [AbsentField]>
          : IsFixedTuple<M> extends true
            ? Depth["length"] extends MaxDepth
              ? ExpandCutoff
              : M extends readonly unknown[]
                ? M extends Required<M>
                  ? ExpandTupleElements<M, [...Depth, unknown], Max>
                  : ExpandCutoff
                : ExpandCutoff
            : [M] extends [object]
              ? HasIndexSignature<M> extends true
                ? ExpandCutoff
                : IsPlainObjectType<M> extends true
                  ? Depth["length"] extends MaxDepth
                    ? ExpandCutoff
                    : [keyof M] extends [never]
                      ? ExpandOk<readonly [{}]>
                      : BoundedUnionToTuple<keyof M, Max> extends ExpandOk<infer Keys extends readonly PropertyKey[]>
                        ? ExpandObjectFields<M, Keys, [...Depth, unknown], Max>
                        : ExpandCutoff
                  : ExpandOk<readonly [M]>
              : ExpandOk<readonly [M]>;

type ExpandObservationMembers<
  Members extends readonly unknown[],
  Depth extends readonly unknown[],
  Max extends number,
  Acc extends readonly unknown[] = [],
> = Members extends readonly [infer Head, ...infer Tail]
  ? ExpandSingleObservation<Head, Depth, Max> extends ExpandOk<infer HeadObs>
    ? BoundedConcat<Acc, HeadObs, Max> extends ExpandOk<infer NextAcc>
      ? ExpandObservationMembers<Tail, Depth, Max, NextAcc>
      : ExpandCutoff
    : ExpandCutoff
  : ExpandOk<Acc>;

type ExpandObservation<T, Depth extends readonly unknown[] = [], Max extends number = MaxCases> =
  IsAny<T> extends true
    ? ExpandCutoff
    : IsUnknown<T> extends true
      ? ExpandCutoff
      : BoundedUnionToTuple<T, Max> extends ExpandOk<infer Members>
        ? ExpandObservationMembers<Members, Depth, Max>
        : ExpandCutoff;

type WrapSourceCells<
  Source,
  Observations extends readonly unknown[],
  Max extends number,
  Acc extends readonly CaseCell<any, any>[] = [],
> = Observations extends readonly [infer Head, ...infer Tail]
  ? Acc["length"] extends Max
    ? ExpandCutoff
    : WrapSourceCells<Source, Tail, Max, [...Acc, CaseCell<Source, Head>]>
  : ExpandOk<Acc>;

type ExpandSourceMembers<
  Members extends readonly unknown[],
  Depth extends readonly unknown[],
  Max extends number,
  Acc extends readonly CaseCell<any, any>[] = [],
  P = never,
  IsWrapped extends boolean = false,
> = Members extends readonly [infer Head, ...infer Tail]
  ? (IsWrapped extends true ? Head : CaseCell<Head, Head>) extends CaseCell<infer Source, infer Obs>
    ? ExpandSingleObservation<[P] extends [never] ? Obs : Focus<Obs, P>, Depth, Max> extends ExpandOk<infer HeadObs>
      ? WrapSourceCells<Source, HeadObs, Max, Acc> extends ExpandOk<infer NextAcc extends readonly CaseCell<any, any>[]>
        ? ExpandSourceMembers<Tail, Depth, Max, NextAcc, P, IsWrapped>
        : ExpandCutoff
      : ExpandCutoff
    : ExpandCutoff
  : ExpandOk<Acc>;

/**
 * Production bounded finite-case expansion helper.
 * Stops before exceeding `MaxDepth` (8 structural levels) or `MaxCases` (64 alternatives).
 * Preserves the original source type separately from optional-absence observations.
 */
export type ExpandFiniteCases<T, Depth extends readonly unknown[] = [], Max extends number = MaxCases, P = never> =
  IsAny<T> extends true
    ? ExpandCutoff
    : IsUnknown<T> extends true
      ? ExpandCutoff
      : BoundedUnionToTuple<T, Max> extends ExpandOk<infer Members>
        ? ExpandSourceMembers<Members, Depth, Max, [], P>
        : ExpandCutoff;

// ---------------------------------------------------------------------------
// Three-valued coverage classification: "Always" | "Never" | "Maybe"
// ---------------------------------------------------------------------------

export type CoverageResult = "Always" | "Never" | "Maybe";

type CombineOr<A extends CoverageResult, B extends CoverageResult> = A extends "Always"
  ? "Always"
  : B extends "Always"
    ? "Always"
    : A extends "Never"
      ? B
      : "Maybe";

type CombineAnd<A extends CoverageResult, B extends CoverageResult> = A extends "Never"
  ? "Never"
  : B extends "Never"
    ? "Never"
    : A extends "Always"
      ? B
      : "Maybe";

type InvertCoverage<C extends CoverageResult> = C extends "Always" ? "Never" : C extends "Never" ? "Always" : "Maybe";

type ClassifyPrimitive<Obs, K extends import("@fncts/pattern/Pattern/definition").PrimitiveKind> = [Obs] extends [
  AbsentField,
]
  ? "Never"
  : IsAny<Obs> extends true
    ? "Maybe"
    : IsUnknown<Obs> extends true
      ? "Maybe"
      : K extends "nonNullable"
        ? [Obs] extends [null | undefined]
          ? "Never"
          : [Extract<Obs, null | undefined>] extends [never]
            ? "Always"
            : "Maybe"
        : K extends "nullish"
          ? [Obs] extends [null | undefined]
            ? "Always"
            : [Extract<Obs, null | undefined>] extends [never]
              ? "Never"
              : "Maybe"
          : [Obs] extends [PrimitiveTypeOf<K>]
            ? "Always"
            : [Extract<Obs, PrimitiveTypeOf<K>>] extends [never]
              ? "Never"
              : "Maybe";

type ClassifyLiteral<Obs, Pat> = [Obs] extends [AbsentField]
  ? "Never"
  : IsAny<Obs> extends true
    ? "Maybe"
    : IsUnknown<Obs> extends true
      ? "Maybe"
      : IsSingleLiteral<Pat> extends true
        ? ExactEqual<Obs, Pat> extends true
          ? "Always"
          : IsSingleLiteral<Obs> extends true
            ? "Never"
            : [Obs & Pat] extends [never]
              ? "Never"
              : "Maybe"
        : [Obs & Pat] extends [never]
          ? "Never"
          : "Maybe";

type ClassifyUnion<
  Obs,
  Ps extends readonly unknown[],
  Depth extends readonly unknown[],
  Acc extends CoverageResult = "Never",
> = Acc extends "Always"
  ? "Always"
  : Ps extends readonly [infer Head, ...infer Tail]
    ? ClassifyUnion<Obs, Tail, Depth, CombineOr<Acc, Classify<Obs, Head, Depth>>>
    : Acc;

type ClassifyIntersection<
  Obs,
  Ps extends readonly unknown[],
  Depth extends readonly unknown[],
  Acc extends CoverageResult = "Always",
> = Acc extends "Never"
  ? "Never"
  : Ps extends readonly [infer Head, ...infer Tail]
    ? ClassifyIntersection<Obs, Tail, Depth, CombineAnd<Acc, Classify<Obs, Head, Depth>>>
    : Acc;

type ClassifyTupleElems<
  Obs extends readonly unknown[],
  Pat extends readonly unknown[],
  Depth extends readonly unknown[],
  Acc extends CoverageResult = "Always",
> = Acc extends "Never"
  ? "Never"
  : Obs extends readonly [infer OHead, ...infer OTail]
    ? Pat extends readonly [infer PHead, ...infer PTail]
      ? ClassifyTupleElems<OTail, PTail, Depth, CombineAnd<Acc, Classify<OHead, PHead, [unknown, ...Depth]>>>
      : "Never"
    : Pat extends readonly []
      ? Acc
      : "Never";

type ClassifyArrayOverTuple<
  Obs extends readonly unknown[],
  Item,
  Depth extends readonly unknown[],
  Acc extends CoverageResult = "Always",
> = Acc extends "Never"
  ? "Never"
  : Obs extends readonly [infer OHead, ...infer OTail]
    ? ClassifyArrayOverTuple<OTail, Item, Depth, CombineAnd<Acc, Classify<OHead, Item, [unknown, ...Depth]>>>
    : Acc;

type ClassifyObjectKeys<
  Obs,
  Pat,
  Keys extends readonly PropertyKey[],
  Depth extends readonly unknown[],
  Acc extends CoverageResult = "Always",
> = Acc extends "Never"
  ? "Never"
  : Keys extends readonly [infer K extends PropertyKey, ...infer Tail extends readonly PropertyKey[]]
    ? ClassifyObjectKeys<
        Obs,
        Pat,
        Tail,
        Depth,
        CombineAnd<Acc, K extends keyof Obs ? Classify<Obs[K], Pat[K & keyof Pat], [unknown, ...Depth]> : "Maybe">
      >
    : Acc;

export type Classify<Obs, Pat, Depth extends readonly unknown[] = []> = [Pat] extends [WildcardPattern]
  ? [Obs] extends [AbsentField]
    ? "Never"
    : "Always"
  : Pat extends SelectNamedPattern<any, infer Inner>
    ? Classify<Obs, Inner, Depth>
    : Pat extends SelectAnonymousPattern<infer Inner>
      ? Classify<Obs, Inner, Depth>
      : Pat extends OptionalPattern<infer Inner>
        ? [Obs] extends [AbsentField | undefined]
          ? "Always"
          : Classify<Obs, Inner, Depth>
        : Pat extends PrimitivePattern<infer K>
          ? ClassifyPrimitive<Obs, K>
          : Pat extends UnionPattern<infer Ps>
            ? ClassifyUnion<Obs, Ps, Depth>
            : Pat extends IntersectionPattern<infer Ps>
              ? ClassifyIntersection<Obs, Ps, Depth>
              : Pat extends NotPattern<infer Inner>
                ? [Obs] extends [AbsentField]
                  ? "Never"
                  : InvertCoverage<Classify<Obs, Inner, Depth>>
                : Pat extends WhenPattern<any, any, any>
                  ? [Obs] extends [AbsentField]
                    ? "Never"
                    : "Maybe"
                  : Pat extends TypePattern<any>
                    ? [Obs] extends [AbsentField]
                      ? "Never"
                      : "Maybe"
                    : Depth["length"] extends MaxDepth
                      ? [Pat] extends [object]
                        ? "Maybe"
                        : ClassifyLiteral<Obs, Pat>
                      : Pat extends ArrayPattern<infer Item>
                        ? [Obs] extends [AbsentField]
                          ? "Never"
                          : IsFixedTuple<Obs> extends true
                            ? Obs extends readonly unknown[]
                              ? ClassifyArrayOverTuple<Obs, Item, Depth>
                              : "Never"
                            : Obs extends readonly (infer Elem)[]
                              ? Classify<Elem, Item, [unknown, ...Depth]> extends "Always"
                                ? "Always"
                                : "Maybe"
                              : IsAny<Obs> extends true
                                ? "Maybe"
                                : IsUnknown<Obs> extends true
                                  ? "Maybe"
                                  : "Never"
                        : IsFixedTuple<Pat> extends true
                          ? [Obs] extends [AbsentField]
                            ? "Never"
                            : IsFixedTuple<Obs> extends true
                              ? Obs extends readonly unknown[]
                                ? Pat extends readonly unknown[]
                                  ? ClassifyTupleElems<Obs, Pat, Depth>
                                  : "Never"
                                : "Never"
                              : Obs extends readonly unknown[]
                                ? "Maybe"
                                : IsAny<Obs> extends true
                                  ? "Maybe"
                                  : IsUnknown<Obs> extends true
                                    ? "Maybe"
                                    : "Never"
                          : IsPlainObjectPattern<Pat> extends true
                            ? [Obs] extends [AbsentField]
                              ? "Never"
                              : IsPlainObjectType<Obs> extends true
                                ? BoundedUnionToTuple<keyof Pat, MaxCases> extends ExpandOk<
                                    infer Keys extends readonly PropertyKey[]
                                  >
                                  ? ClassifyObjectKeys<Obs, Pat, Keys, Depth>
                                  : "Maybe"
                                : IsAny<Obs> extends true
                                  ? "Maybe"
                                  : IsUnknown<Obs> extends true
                                    ? "Maybe"
                                    : [Obs] extends [object]
                                      ? "Maybe"
                                      : "Never"
                            : ClassifyLiteral<Obs, Pat>;

type FilterCases<
  Cells extends readonly CaseCell<any, any>[],
  Pat,
  Acc extends readonly CaseCell<any, any>[] = [],
> = Cells extends readonly [infer Head extends CaseCell<any, any>, ...infer Tail extends readonly CaseCell<any, any>[]]
  ? Classify<Head["observation"], Pat> extends "Always"
    ? FilterCases<Tail, Pat, Acc>
    : FilterCases<Tail, Pat, [...Acc, Head]>
  : Acc;

type SubtractFromCells<Cells extends readonly CaseCell<any, any>[], Pat> =
  FilterCases<Cells, Pat> extends infer Surviving extends readonly CaseCell<any, any>[]
    ? Surviving["length"] extends 0
      ? EmptyRemaining
      : CasesRemaining<Surviving>
    : CasesRemaining<Cells>;

export type SubtractRemaining<State, P> = [P] extends [WildcardPattern]
  ? EmptyRemaining
  : [State] extends [EmptyRemaining]
    ? EmptyRemaining
    : [State] extends [CasesRemaining<infer Cells>]
      ? ExpandSourceMembers<Cells, [], MaxCases, [], P, true> extends ExpandOk<
          infer Expanded extends readonly CaseCell<any, any>[]
        >
        ? SubtractFromCells<Expanded, P>
        : State
      : [State] extends [UnresolvedRemaining<infer Original>]
        ? ExpandFiniteCases<Original, [], MaxCases, P> extends ExpandOk<
            infer Expanded extends readonly CaseCell<any, any>[]
          >
          ? SubtractFromCells<Expanded, P>
          : State
        : State;

export type IsExhausted<State> = State extends EmptyRemaining ? true : false;
