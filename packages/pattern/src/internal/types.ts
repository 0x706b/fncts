import type {
  ArrayPattern,
  IntersectionPattern,
  NotPattern,
  OptionalPattern,
  PatternNode,
  PrimitiveKind,
  PrimitivePattern,
  SelectAnonymousPattern,
  SelectNamedPattern,
  TypePattern,
  UnionPattern,
  WhenPattern,
  WildcardPattern,
} from "@fncts/pattern/Pattern/definition";
import type { Check } from "@fncts/typelevel";

export type PrimitiveTypeOf<K extends PrimitiveKind> = K extends "string"
  ? string
  : K extends "number"
    ? number
    : K extends "boolean"
      ? boolean
      : K extends "bigint"
        ? bigint
        : K extends "symbol"
          ? symbol
          : K extends "nullish"
            ? null | undefined
            : K extends "nonNullable"
              ? {}
              : never;

type IsAny<T> = 0 extends 1 & T ? true : false;
type IsUnknown<T> = unknown extends T ? (IsAny<T> extends true ? false : true) : false;
type IsFixedTuple<T> = [T] extends [readonly unknown[]] ? (number extends T["length"] ? false : true) : false;
type IsReadonlyTupleOrArray<T> = T extends any[] ? false : T extends readonly unknown[] ? true : false;

export type IsSingleLiteral<P> = [P] extends [string | number | boolean | bigint | symbol | null | undefined]
  ? string extends P
    ? false
    : number extends P
      ? false
      : boolean extends P
        ? false
        : bigint extends P
          ? false
          : symbol extends P
            ? false
            : Check<Check.IsUnion<P>> extends Check.True
              ? false
              : P extends string
                ? {} extends Record<P, unknown>
                  ? false
                  : true
                : true
  : false;

type IsPlainObjectPattern<P> =
  IsAny<P> extends true
    ? false
    : IsUnknown<P> extends true
      ? false
      : [P] extends [PatternNode]
        ? false
        : [P] extends [(...args: any[]) => any]
          ? false
          : [P] extends [readonly unknown[]]
            ? false
            : [P] extends [object]
              ? true
              : false;

type AnyAcceptsAbsence<Ps extends readonly unknown[]> = Ps extends readonly [infer Head, ...infer Tail]
  ? AcceptsAbsence<Head> extends true
    ? true
    : AnyAcceptsAbsence<Tail>
  : false;

type AllAcceptsAbsence<Ps extends readonly unknown[]> = Ps extends readonly [infer Head, ...infer Tail]
  ? AcceptsAbsence<Head> extends true
    ? AllAcceptsAbsence<Tail>
    : false
  : true;

export type AcceptsAbsence<P, Depth extends readonly unknown[] = []> = Depth["length"] extends 8
  ? false
  : P extends OptionalPattern<any>
    ? true
    : P extends SelectNamedPattern<any, infer Inner>
      ? AcceptsAbsence<Inner, [...Depth, unknown]>
      : P extends SelectAnonymousPattern<infer Inner>
        ? AcceptsAbsence<Inner, [...Depth, unknown]>
        : P extends UnionPattern<infer Ps>
          ? AnyAcceptsAbsence<Ps>
          : P extends IntersectionPattern<infer Ps>
            ? AllAcceptsAbsence<Ps>
            : false;

type IsCertifiedToAccept<I, P> = P extends WildcardPattern
  ? true
  : P extends SelectNamedPattern<any, infer Inner>
    ? IsCertifiedToAccept<I, Inner>
    : P extends SelectAnonymousPattern<infer Inner>
      ? IsCertifiedToAccept<I, Inner>
      : P extends OptionalPattern<infer Inner>
        ? [I] extends [undefined]
          ? true
          : IsCertifiedToAccept<I, Inner>
        : P extends PrimitivePattern<infer K>
          ? [I] extends [PrimitiveTypeOf<K>]
            ? true
            : false
          : P extends UnionPattern<infer Ps>
            ? AnyCertified<I, Ps>
            : P extends IntersectionPattern<infer Ps>
              ? AllCertified<I, Ps>
              : IsSingleLiteral<P> extends true
                ? [I] extends [P]
                  ? true
                  : false
                : false;

type AnyCertified<I, Ps extends readonly unknown[]> = Ps extends readonly [infer Head, ...infer Tail]
  ? IsCertifiedToAccept<I, Head> extends true
    ? true
    : AnyCertified<I, Tail>
  : false;

type AllCertified<I, Ps extends readonly unknown[]> = Ps extends readonly [infer Head, ...infer Tail]
  ? IsCertifiedToAccept<I, Head> extends true
    ? AllCertified<I, Tail>
    : false
  : true;

type NarrowTuplePositions<
  I extends readonly unknown[],
  P extends readonly unknown[],
  Depth extends readonly unknown[],
> = I["length"] extends P["length"]
  ? CheckTupleFeasible<I, P, Depth> extends true
    ? {
        [K in keyof I]: K extends keyof P ? Possible<I[K], P[K], [...Depth, unknown]> : I[K];
      }
    : never
  : never;

type CheckTupleFeasible<
  I extends readonly unknown[],
  P extends readonly unknown[],
  Depth extends readonly unknown[],
> = I extends readonly [infer IHead, ...infer ITail]
  ? P extends readonly [infer PHead, ...infer PTail]
    ? [Possible<IHead, PHead, [...Depth, unknown]>] extends [never]
      ? false
      : CheckTupleFeasible<ITail, PTail, Depth>
    : false
  : P extends readonly []
    ? true
    : false;

type NarrowTupleFromArray<Elem, P extends readonly unknown[], Depth extends readonly unknown[]> = {
  -readonly [K in keyof P]: Possible<Elem, P[K], [...Depth, unknown]>;
};

type NarrowArray<I, Item, Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? any
    : IsUnknown<I> extends true
      ? readonly Possible<unknown, Item, [...Depth, unknown]>[]
      : I extends readonly (infer Elem)[]
        ? IsReadonlyTupleOrArray<I> extends true
          ? readonly Possible<Elem, Item, [...Depth, unknown]>[]
          : Possible<Elem, Item, [...Depth, unknown]>[]
        : never;

type NarrowedPropValue<I, P, K extends keyof I, Depth extends readonly unknown[]> = K extends keyof P
  ? Possible<I[K], P[K], [...Depth, unknown]>
  : I[K];

type CheckObjectKeysFeasible<I, P, Depth extends readonly unknown[]> = [
  Exclude<
    {
      [K in keyof P & keyof I]: AcceptsAbsence<P[K]> extends true
        ? never
        : [Possible<Exclude<I[K], undefined>, P[K], [...Depth, unknown]>] extends [never]
          ? [undefined] extends [I[K]]
            ? [Possible<undefined, P[K], [...Depth, unknown]>] extends [never]
              ? K
              : never
            : K
          : never;
    }[keyof P & keyof I],
    never
  >,
] extends [never]
  ? true
  : false;

type RequiredPatternKeys<I, P> = {
  [K in keyof I]: K extends keyof P ? (AcceptsAbsence<P[K]> extends true ? never : K) : never;
}[keyof I];

type OptionalRemainingKeys<I, P> = Exclude<keyof I, RequiredPatternKeys<I, P>>;

// Require matched keys before narrowing their values, preserving only accepted undefined.
type NarrowObjectKeys<I, P, Depth extends readonly unknown[]> = {
  [K in keyof Required<Pick<I, RequiredPatternKeys<I, P> & keyof I>>]: NarrowedPropValue<I, P, K, Depth>;
} & {
  [K in keyof Pick<I, OptionalRemainingKeys<I, P>>]: NarrowedPropValue<I, P, K, Depth>;
} extends infer Combined
  ? { [K in keyof Combined]: Combined[K] }
  : never;

type NarrowObjectMember<I, P, Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? any
    : IsUnknown<I> extends true
      ? {
          readonly [K in keyof P]: AcceptsAbsence<P[K]> extends true
            ? Possible<unknown, P[K], [...Depth, unknown]> | undefined
            : Possible<unknown, P[K], [...Depth, unknown]>;
        }
      : I extends object
        ? CheckObjectKeysFeasible<I, P, Depth> extends true
          ? NarrowObjectKeys<I, P, Depth>
          : never
        : never;

type PossibleUnion<I, Ps extends readonly unknown[], Depth extends readonly unknown[]> = Ps extends readonly [
  infer Head,
  ...infer Tail,
]
  ? Possible<I, Head, [...Depth, unknown]> | PossibleUnion<I, Tail, Depth>
  : never;

type PossibleIntersection<I, Ps extends readonly unknown[], Depth extends readonly unknown[]> = Ps extends readonly [
  infer Head,
  ...infer Tail,
]
  ? PossibleIntersection<Possible<I, Head, [...Depth, unknown]>, Tail, Depth>
  : I;

/**
 * Sound over-approximation of the original whole values from `I` that can match `P`.
 * Preserves outer-union correlations and readonly structure for dense arrays and tuples.
 */
export type Possible<I, P, Depth extends readonly unknown[] = []> = Depth["length"] extends 8
  ? I
  : I extends unknown
    ? P extends WildcardPattern
      ? I
      : P extends SelectNamedPattern<any, infer Inner>
        ? Possible<I, Inner, [...Depth, unknown]>
        : P extends SelectAnonymousPattern<infer Inner>
          ? Possible<I, Inner, [...Depth, unknown]>
          : P extends OptionalPattern<infer Inner>
            ? IsAny<I> extends true
              ? any
              : (undefined extends I ? undefined : never) | Possible<Exclude<I, undefined>, Inner, [...Depth, unknown]>
            : P extends PrimitivePattern<infer K>
              ? IsAny<I> extends true
                ? PrimitiveTypeOf<K>
                : IsUnknown<I> extends true
                  ? PrimitiveTypeOf<K>
                  : K extends "nonNullable"
                    ? NonNullable<I>
                    : Extract<I, PrimitiveTypeOf<K>>
              : P extends TypePattern<infer A>
                ? IsAny<I> extends true
                  ? A
                  : [I] extends [A]
                    ? I
                    : [A] extends [I]
                      ? A
                      : I & A
                : P extends WhenPattern<any, infer O, infer IsRef>
                  ? true extends IsRef
                    ? IsAny<I> extends true
                      ? O
                      : Extract<I, O> extends never
                        ? I & O
                        : Extract<I, O>
                    : I
                  : P extends UnionPattern<infer Ps>
                    ? PossibleUnion<I, Ps, Depth>
                    : P extends IntersectionPattern<infer Ps>
                      ? PossibleIntersection<I, Ps, Depth>
                      : P extends NotPattern<infer Inner>
                        ? IsCertifiedToAccept<I, Inner> extends true
                          ? never
                          : I
                        : P extends ArrayPattern<infer Item>
                          ? NarrowArray<I, Item, Depth>
                          : IsFixedTuple<P> extends true
                            ? P extends readonly unknown[]
                              ? IsAny<I> extends true
                                ? NarrowTupleFromArray<unknown, P, Depth>
                                : IsUnknown<I> extends true
                                  ? NarrowTupleFromArray<unknown, P, Depth>
                                  : IsFixedTuple<I> extends true
                                    ? I extends readonly unknown[]
                                      ? NarrowTuplePositions<I, P, Depth>
                                      : never
                                    : I extends readonly (infer Elem)[]
                                      ? NarrowTupleFromArray<Elem, P, Depth>
                                      : never
                              : never
                            : IsPlainObjectPattern<P> extends true
                              ? NarrowObjectMember<I, P, Depth>
                              : IsAny<I> extends true
                                ? P
                                : P extends I
                                  ? P
                                  : [I] extends [P]
                                    ? I
                                    : never
    : never;
