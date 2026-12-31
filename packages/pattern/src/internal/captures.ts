import type { Possible } from "@fncts/pattern/internal/types";
import type {
  ArrayPattern,
  IntersectionPattern,
  NotPattern,
  OptionalPattern,
  SelectAnonymousPattern,
  SelectNamedPattern,
  UnionPattern,
} from "@fncts/pattern/Pattern/definition";
import type { CaptureFieldShape, CaptureShape } from "@fncts/pattern/PatternMatcher/definition";
import type { Check } from "@fncts/typelevel";

import { InvalidPatternError } from "@fncts/pattern/errors";
import { AnonymousCaptureKey } from "@fncts/pattern/PatternMatcher/definition";

// ---------------------------------------------------------------------------
// Null-prototype data record helpers (safe for __proto__, constructor, etc.)
// ---------------------------------------------------------------------------

export function createNullRecord<T = unknown>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

export function defineDataProp<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

export function definePropAny(target: Record<PropertyKey, unknown>, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

export function mergeSelectionRecords(
  a: Record<PropertyKey, unknown> | undefined,
  b: Record<PropertyKey, unknown> | undefined,
): Record<PropertyKey, unknown> | undefined {
  if (a === undefined) {
    return b;
  }
  if (b === undefined) {
    return a;
  }
  const out = Object.create(null) as Record<PropertyKey, unknown>;
  for (const key of Reflect.ownKeys(a)) {
    definePropAny(out, key, a[key]);
  }
  for (const key of Reflect.ownKeys(b)) {
    definePropAny(out, key, b[key]);
  }
  return out;
}

export function makeSkippedSelections(shape: CaptureShape): Record<PropertyKey, unknown> | undefined {
  if (shape.mode === "none") {
    return undefined;
  }
  const out = Object.create(null) as Record<PropertyKey, unknown>;
  if (shape.mode === "anonymous") {
    definePropAny(out, AnonymousCaptureKey, undefined);
    return out;
  }
  for (const key of Object.keys(shape.fields)) {
    definePropAny(out, key, undefined);
  }
  return out;
}

export function aggregateArraySelections(
  shape: CaptureShape,
  elementResults: ReadonlyArray<Record<PropertyKey, unknown> | undefined>,
): Record<PropertyKey, unknown> | undefined {
  if (shape.mode === "none") {
    return undefined;
  }
  const out = Object.create(null) as Record<PropertyKey, unknown>;
  if (shape.mode === "anonymous") {
    const arr: unknown[] = new Array(elementResults.length);
    for (let i = 0; i < elementResults.length; i++) {
      arr[i] = elementResults[i]?.[AnonymousCaptureKey];
    }
    definePropAny(out, AnonymousCaptureKey, arr);
    return out;
  }
  for (const key of Object.keys(shape.fields)) {
    const arr: unknown[] = new Array(elementResults.length);
    for (let i = 0; i < elementResults.length; i++) {
      arr[i] = elementResults[i]?.[key];
    }
    definePropAny(out, key, arr);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Runtime CaptureShape algebra
// ---------------------------------------------------------------------------

export const NONE_CAPTURE_SHAPE: CaptureShape = { mode: "none" };

export function mergeCaptureShapes(left: CaptureShape, right: CaptureShape): CaptureShape {
  if (left.mode === "none") {
    return right;
  }
  if (right.mode === "none") {
    return left;
  }
  if (left.mode !== right.mode) {
    throw new InvalidPatternError("InvalidCapture");
  }
  if (left.mode === "anonymous") {
    throw new InvalidPatternError("InvalidCapture");
  }
  const rightFields = (right as Extract<CaptureShape, { readonly mode: "named" }>).fields;
  const merged      = createNullRecord<CaptureFieldShape>();
  for (const key of Object.keys(left.fields)) {
    defineDataProp(merged, key, left.fields[key]!);
  }
  for (const key of Object.keys(rightFields)) {
    if (Object.prototype.hasOwnProperty.call(merged, key)) {
      throw new InvalidPatternError("InvalidCapture");
    }
    defineDataProp(merged, key, rightFields[key]!);
  }
  return { mode: "named", fields: merged };
}

export function wrapArrayCaptureShape(inner: CaptureShape): CaptureShape {
  if (inner.mode === "none") {
    return NONE_CAPTURE_SHAPE;
  }
  if (inner.mode === "anonymous") {
    return { mode: "anonymous", arrayDepth: inner.arrayDepth + 1 };
  }
  const fields = createNullRecord<CaptureFieldShape>();
  for (const key of Object.keys(inner.fields)) {
    defineDataProp(fields, key, { arrayDepth: inner.fields[key]!.arrayDepth + 1 });
  }
  return { mode: "named", fields };
}

function captureShapesEqual(a: CaptureShape, b: CaptureShape): boolean {
  if (a.mode !== b.mode) {
    return false;
  }
  if (a.mode === "none") {
    return true;
  }
  if (a.mode === "anonymous") {
    return a.arrayDepth === (b as Extract<CaptureShape, { readonly mode: "anonymous" }>).arrayDepth;
  }
  const bFields = (b as Extract<CaptureShape, { readonly mode: "named" }>).fields;
  const aKeys   = Object.keys(a.fields);
  const bKeys   = Object.keys(bFields);
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bFields, key)) {
      return false;
    }
    if (a.fields[key]!.arrayDepth !== bFields[key]!.arrayDepth) {
      return false;
    }
  }
  return true;
}

export function unifyUnionCaptureShapes(shapes: ReadonlyArray<CaptureShape>): CaptureShape {
  if (shapes.length === 0) {
    throw new InvalidPatternError("EmptyLogical");
  }
  const first = shapes[0]!;
  for (let i = 1; i < shapes.length; i++) {
    if (!captureShapesEqual(first, shapes[i]!)) {
      throw new InvalidPatternError("InvalidCapture");
    }
  }
  return first;
}

export function assertNoCaptures(shape: CaptureShape): void {
  if (shape.mode !== "none") {
    throw new InvalidPatternError("InvalidCapture");
  }
}

// ---------------------------------------------------------------------------
// Static capture shape validation & detection
// ---------------------------------------------------------------------------

// Capture analysis must reject unresolved shapes, independently of coverage limits.
type CaptureShapeDepthLimit = 16;

type StaticNone = { readonly mode: "none" };
type StaticInvalid = { readonly mode: "invalid" };
type StaticAnon<ArrayDepth extends readonly unknown[]> = {
  readonly mode: "anonymous";
  readonly arrayDepth: ArrayDepth;
};
type StaticNamed<Fields extends Readonly<Record<string, readonly unknown[]>>> = {
  readonly mode: "named";
  readonly fields: Fields;
};

type StaticShape = StaticNone | StaticInvalid | StaticAnon<any> | StaticNamed<any>;

type IsSingleStringLiteral<Name> = [Name] extends [string]
  ? string extends Name
    ? false
    : [Name] extends [never]
      ? false
      : Check<Check.IsUnion<Name>> extends Check.True
        ? false
        : true
  : false;

type MergeStaticShapes<A, B> = A extends StaticInvalid
  ? StaticInvalid
  : B extends StaticInvalid
    ? StaticInvalid
    : A extends StaticNone
      ? B
      : B extends StaticNone
        ? A
        : A extends StaticAnon<any>
          ? StaticInvalid
          : B extends StaticAnon<any>
            ? StaticInvalid
            : A extends StaticNamed<infer AF>
              ? B extends StaticNamed<infer BF>
                ? [keyof AF & keyof BF] extends [never]
                  ? StaticNamed<{
                      readonly [K in keyof AF | keyof BF]: K extends keyof AF ? AF[K] : BF[K & keyof BF];
                    }>
                  : StaticInvalid
                : StaticInvalid
              : StaticInvalid;

type WrapArrayStaticShape<S> = S extends StaticNone
  ? StaticNone
  : S extends StaticInvalid
    ? StaticInvalid
    : S extends StaticAnon<infer AD>
      ? StaticAnon<[...AD, unknown]>
      : S extends StaticNamed<infer Fields>
        ? StaticNamed<{
            readonly [K in keyof Fields]: [...Fields[K], unknown];
          }>
        : StaticInvalid;

type ExactEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type StaticShapesCompatible<A, B> = A extends StaticInvalid
  ? false
  : B extends StaticInvalid
    ? false
    : A extends StaticNone
      ? B extends StaticNone
        ? true
        : false
      : A extends StaticAnon<infer AD>
        ? B extends StaticAnon<infer BD>
          ? ExactEqual<AD["length"], BD["length"]>
          : false
        : A extends StaticNamed<infer AF>
          ? B extends StaticNamed<infer BF>
            ? ExactEqual<keyof AF, keyof BF> extends true
              ? false extends {
                  [K in keyof AF]: K extends keyof BF ? ExactEqual<AF[K]["length"], BF[K]["length"]> : false;
                }[keyof AF]
                ? false
                : true
              : false
            : false
          : false;

type MergeTupleStaticShapes<Ps extends readonly unknown[], Depth extends readonly unknown[]> = Ps extends readonly [
  infer Head,
  ...infer Tail,
]
  ? MergeStaticShapes<StaticCaptureShape<Head, Depth>, MergeTupleStaticShapes<Tail, Depth>>
  : StaticNone;

type UnifyUnionStaticShapes<Ps extends readonly unknown[], Depth extends readonly unknown[]> = Ps extends readonly [
  infer First,
  ...infer Rest,
]
  ? CheckUnionRest<StaticCaptureShape<First, Depth>, Rest, Depth>
  : StaticInvalid;

type CheckUnionRest<
  FirstShape,
  Rest extends readonly unknown[],
  Depth extends readonly unknown[],
> = FirstShape extends StaticInvalid
  ? StaticInvalid
  : Rest extends readonly [infer Head, ...infer Tail]
    ? StaticShapesCompatible<FirstShape, StaticCaptureShape<Head, Depth>> extends true
      ? CheckUnionRest<FirstShape, Tail, Depth>
      : StaticInvalid
    : FirstShape;

type MergeObjectKeysStaticShapes<Obj, Keys extends readonly PropertyKey[], Depth extends readonly unknown[]> = [
  Keys,
] extends [never]
  ? StaticInvalid
  : Keys extends readonly [infer K extends PropertyKey, ...infer Tail extends readonly PropertyKey[]]
    ? MergeStaticShapes<StaticCaptureShape<Obj[K & keyof Obj], Depth>, MergeObjectKeysStaticShapes<Obj, Tail, Depth>>
    : StaticNone;

type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (k: infer I) => void ? I : never;
type LastOfUnion<U> = UnionToIntersection<U extends unknown ? () => U : never> extends () => infer R ? R : never;

type KeysToTuple<U, Acc extends readonly PropertyKey[] = [], Depth extends readonly unknown[] = []> = [U] extends [
  never,
]
  ? Acc
  : Depth["length"] extends 32
    ? never
    : [LastOfUnion<U>] extends [infer Last extends PropertyKey]
      ? KeysToTuple<Exclude<U, Last>, [...Acc, Last], [...Depth, unknown]>
      : Acc;

export type StaticCaptureShape<
  P,
  Depth extends readonly unknown[] = [],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? StaticInvalid
  : P extends SelectNamedPattern<infer Name, infer Inner>
    ? IsSingleStringLiteral<Name> extends true
      ? MergeStaticShapes<
          StaticNamed<{ readonly [K in Name]: readonly [] }>,
          StaticCaptureShape<Inner, [...Depth, unknown]>
        >
      : StaticInvalid
    : P extends SelectAnonymousPattern<infer Inner>
      ? MergeStaticShapes<StaticAnon<readonly []>, StaticCaptureShape<Inner, [...Depth, unknown]>>
      : P extends OptionalPattern<infer Inner>
        ? StaticCaptureShape<Inner, [...Depth, unknown]>
        : P extends ArrayPattern<infer Item>
          ? WrapArrayStaticShape<StaticCaptureShape<Item, [...Depth, unknown]>>
          : P extends UnionPattern<infer Ps>
            ? UnifyUnionStaticShapes<Ps, [...Depth, unknown]>
            : P extends IntersectionPattern<infer Ps>
              ? MergeTupleStaticShapes<Ps, [...Depth, unknown]>
              : P extends NotPattern<infer Inner>
                ? StaticCaptureShape<Inner, [...Depth, unknown]> extends StaticNone
                  ? StaticNone
                  : StaticInvalid
                : P extends readonly unknown[]
                  ? MergeTupleStaticShapes<P, [...Depth, unknown]>
                  : P extends object
                    ? MergeObjectKeysStaticShapes<P, KeysToTuple<keyof P>, [...Depth, unknown]>
                    : StaticNone;

export type IsValidCapturePattern<P> = StaticCaptureShape<P> extends StaticInvalid ? never : unknown;

type HasCaptureInTuple<Ps extends readonly unknown[], Depth extends readonly unknown[]> = Ps extends readonly [
  infer Head,
  ...infer Tail,
]
  ? HasCapture<Head, Depth> extends true
    ? true
    : HasCaptureInTuple<Tail, Depth>
  : false;

export type HasCapture<P, Depth extends readonly unknown[] = []> = Depth["length"] extends CaptureShapeDepthLimit
  ? true
  : P extends SelectNamedPattern<any, any> | SelectAnonymousPattern<any>
    ? true
    : P extends OptionalPattern<infer Inner>
      ? HasCapture<Inner, [...Depth, unknown]>
      : P extends ArrayPattern<infer Item>
        ? HasCapture<Item, [...Depth, unknown]>
        : P extends UnionPattern<infer Ps>
          ? HasCaptureInTuple<Ps, [...Depth, unknown]>
          : P extends IntersectionPattern<infer Ps>
            ? HasCaptureInTuple<Ps, [...Depth, unknown]>
            : P extends NotPattern<any>
              ? false
              : P extends readonly unknown[]
                ? HasCaptureInTuple<P, [...Depth, unknown]>
                : P extends object
                  ? true extends { [K in keyof P]: HasCapture<P[K], [...Depth, unknown]> }[keyof P]
                    ? true
                    : false
                  : false;

type IsAny<T> = 0 extends 1 & T ? true : false;
type IsUnknown<T> = unknown extends T ? (IsAny<T> extends true ? false : true) : false;
type IsFixedTuple<T> = [T] extends [readonly unknown[]] ? (number extends T["length"] ? false : true) : false;

type Prettify<T> = { readonly [K in keyof T]: T[K] } & {};

type WrapReadonlyArrayNamed<Obj> = {
  readonly [K in keyof Obj]: readonly Obj[K][];
};

type WrapUndefinedNamed<Obj> = {
  readonly [K in keyof Obj]: Obj[K] | undefined;
};

type CollectNamedFromTuple<
  I extends readonly unknown[],
  P extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? {}
  : I extends readonly [infer IHead, ...infer ITail]
    ? P extends readonly [infer PHead, ...infer PTail]
      ? CollectNamed<IHead, PHead, [unknown, ...Depth]> & CollectNamedFromTuple<ITail, PTail, Depth>
      : {}
    : {};

type CollectNamedFromTupleOverElem<
  Elem,
  P extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? {}
  : P extends readonly [infer PHead, ...infer PTail]
    ? CollectNamed<Elem, PHead, [unknown, ...Depth]> & CollectNamedFromTupleOverElem<Elem, PTail, Depth>
    : {};

type CollectNamedFromKeys<
  I,
  P,
  Keys extends readonly PropertyKey[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? {}
  : Keys extends readonly [infer K extends PropertyKey, ...infer Tail extends readonly PropertyKey[]]
    ? (K extends keyof I
        ? CollectNamed<I[K], P[K & keyof P], [unknown, ...Depth]>
        : CollectNamed<unknown, P[K & keyof P], [unknown, ...Depth]>) &
        CollectNamedFromKeys<I, P, Tail, Depth>
    : {};

type CollectNamedFromUnion<
  I,
  Ps extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : Ps extends readonly [infer Head, ...infer Tail]
    ? | ([Possible<I, Head>] extends [never] ? never : CollectNamed<I, Head, [unknown, ...Depth]>)
      | CollectNamedFromUnion<I, Tail, Depth>
    : never;

type CollectNamedFromIntersection<
  I,
  Ps extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? {}
  : Ps extends readonly [infer Head, ...infer Tail]
    ? CollectNamed<I, Head, [unknown, ...Depth]> & CollectNamedFromIntersection<I, Tail, Depth>
    : {};

type CollectNamedObject<I, P, Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? CollectNamedFromKeys<any, P, KeysToTuple<keyof P>, Depth>
    : IsUnknown<I> extends true
      ? CollectNamedFromKeys<{}, P, KeysToTuple<keyof P>, Depth>
      : [Exclude<I, undefined>] extends [object]
        ? CollectNamedFromKeys<Exclude<I, undefined>, P, KeysToTuple<keyof P>, Depth>
        : {};

type CollectNamedTuple<I, P extends readonly unknown[], Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? CollectNamedFromTupleOverElem<any, P, Depth>
    : IsUnknown<I> extends true
      ? CollectNamedFromTupleOverElem<unknown, P, Depth>
      : Exclude<I, undefined> extends infer Arr
        ? IsFixedTuple<Arr> extends true
          ? Arr extends readonly unknown[]
            ? CollectNamedFromTuple<Arr, P, Depth>
            : {}
          : Arr extends readonly (infer Elem)[]
            ? CollectNamedFromTupleOverElem<Elem, P, Depth>
            : {}
        : {};

type CollectNamedArray<I, Item, Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? WrapReadonlyArrayNamed<Prettify<CollectNamed<any, Item, [unknown, ...Depth]>>>
    : IsUnknown<I> extends true
      ? WrapReadonlyArrayNamed<Prettify<CollectNamed<unknown, Item, [unknown, ...Depth]>>>
      : Exclude<I, undefined> extends readonly (infer Elem)[]
        ? WrapReadonlyArrayNamed<Prettify<CollectNamed<Elem, Item, [unknown, ...Depth]>>>
        : {};

type CollectNamed<I, P, Depth extends readonly unknown[] = []> = Depth["length"] extends CaptureShapeDepthLimit
  ? {}
  : P extends SelectNamedPattern<infer Name, infer Inner>
    ? { readonly [K in Name]: Possible<I, Inner> } & CollectNamed<I, Inner, [unknown, ...Depth]>
    : P extends SelectAnonymousPattern<infer Inner>
      ? CollectNamed<I, Inner, [unknown, ...Depth]>
      : P extends OptionalPattern<infer Inner>
        ? WrapUndefinedNamed<Prettify<CollectNamed<Exclude<I, undefined>, Inner, [unknown, ...Depth]>>>
        : P extends ArrayPattern<infer Item>
          ? CollectNamedArray<I, Item, Depth>
          : P extends UnionPattern<infer Ps>
            ? CollectNamedFromUnion<I, Ps, Depth>
            : P extends IntersectionPattern<infer Ps>
              ? CollectNamedFromIntersection<I, Ps, Depth>
              : P extends NotPattern<any>
                ? {}
                : IsFixedTuple<P> extends true
                  ? P extends readonly unknown[]
                    ? CollectNamedTuple<I, P, Depth>
                    : {}
                  : P extends object
                    ? CollectNamedObject<I, P, Depth>
                    : {};

type CollectAnonFromTuple<
  I extends readonly unknown[],
  P extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : I extends readonly [infer IHead, ...infer ITail]
    ? P extends readonly [infer PHead, ...infer PTail]
      ? HasCapture<PHead> extends true
        ? CollectAnon<IHead, PHead, [unknown, ...Depth]>
        : CollectAnonFromTuple<ITail, PTail, Depth>
      : never
    : never;

type CollectAnonFromTupleOverElem<
  Elem,
  P extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : P extends readonly [infer PHead, ...infer PTail]
    ? HasCapture<PHead> extends true
      ? CollectAnon<Elem, PHead, [unknown, ...Depth]>
      : CollectAnonFromTupleOverElem<Elem, PTail, Depth>
    : never;

type CollectAnonFromKeys<
  I,
  P,
  Keys extends readonly PropertyKey[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : Keys extends readonly [infer K extends PropertyKey, ...infer Tail extends readonly PropertyKey[]]
    ? HasCapture<P[K & keyof P]> extends true
      ? K extends keyof I
        ? CollectAnon<I[K], P[K & keyof P], [unknown, ...Depth]>
        : CollectAnon<unknown, P[K & keyof P], [unknown, ...Depth]>
      : CollectAnonFromKeys<I, P, Tail, Depth>
    : never;

type CollectAnonFromUnion<
  I,
  Ps extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : Ps extends readonly [infer Head, ...infer Tail]
    ? | ([Possible<I, Head>] extends [never] ? never : CollectAnon<I, Head, [unknown, ...Depth]>)
      | CollectAnonFromUnion<I, Tail, Depth>
    : never;

type CollectAnonFromIntersection<
  I,
  Ps extends readonly unknown[],
  Depth extends readonly unknown[],
> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : Ps extends readonly [infer Head, ...infer Tail]
    ? HasCapture<Head> extends true
      ? CollectAnon<I, Head, [unknown, ...Depth]>
      : CollectAnonFromIntersection<I, Tail, Depth>
    : never;

type CollectAnonObject<I, P, Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? CollectAnonFromKeys<any, P, KeysToTuple<keyof P>, Depth>
    : IsUnknown<I> extends true
      ? CollectAnonFromKeys<{}, P, KeysToTuple<keyof P>, Depth>
      : [Exclude<I, undefined>] extends [object]
        ? CollectAnonFromKeys<Exclude<I, undefined>, P, KeysToTuple<keyof P>, Depth>
        : never;

type CollectAnonTuple<I, P extends readonly unknown[], Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? CollectAnonFromTupleOverElem<any, P, Depth>
    : IsUnknown<I> extends true
      ? CollectAnonFromTupleOverElem<unknown, P, Depth>
      : Exclude<I, undefined> extends infer Arr
        ? IsFixedTuple<Arr> extends true
          ? Arr extends readonly unknown[]
            ? CollectAnonFromTuple<Arr, P, Depth>
            : never
          : Arr extends readonly (infer Elem)[]
            ? CollectAnonFromTupleOverElem<Elem, P, Depth>
            : never
        : never;

type CollectAnonArray<I, Item, Depth extends readonly unknown[]> =
  IsAny<I> extends true
    ? readonly CollectAnon<any, Item, [unknown, ...Depth]>[]
    : IsUnknown<I> extends true
      ? readonly CollectAnon<unknown, Item, [unknown, ...Depth]>[]
      : Exclude<I, undefined> extends readonly (infer Elem)[]
        ? readonly CollectAnon<Elem, Item, [unknown, ...Depth]>[]
        : never;

type CollectAnon<I, P, Depth extends readonly unknown[] = []> = Depth["length"] extends CaptureShapeDepthLimit
  ? never
  : P extends SelectAnonymousPattern<infer Inner>
    ? Possible<I, Inner>
    : P extends SelectNamedPattern<any, infer Inner>
      ? CollectAnon<I, Inner, [unknown, ...Depth]>
      : P extends OptionalPattern<infer Inner>
        ? CollectAnon<Exclude<I, undefined>, Inner, [unknown, ...Depth]> | undefined
        : P extends ArrayPattern<infer Item>
          ? CollectAnonArray<I, Item, Depth>
          : P extends UnionPattern<infer Ps>
            ? CollectAnonFromUnion<I, Ps, Depth>
            : P extends IntersectionPattern<infer Ps>
              ? CollectAnonFromIntersection<I, Ps, Depth>
              : P extends NotPattern<any>
                ? never
                : IsFixedTuple<P> extends true
                  ? P extends readonly unknown[]
                    ? CollectAnonTuple<I, P, Depth>
                    : never
                  : P extends object
                    ? CollectAnonObject<I, P, Depth>
                    : never;

type SelectionsForMember<I, P> =
  StaticCaptureShape<P> extends StaticInvalid
    ? never
    : StaticCaptureShape<P> extends StaticAnon<any>
      ? CollectAnon<I, P>
      : StaticCaptureShape<P> extends StaticNamed<any>
        ? CollectNamed<I, P> extends infer Raw
          ? Raw extends unknown
            ? Prettify<Raw>
            : never
          : never
        : Possible<I, P>;

/**
 * Typed capture selections extracted from `I` matching `P`.
 * Distributes over outer union `I` to preserve correlations.
 */
export type Selections<I, P> = I extends unknown
  ? [Possible<I, P>] extends [never]
    ? never
    : SelectionsForMember<I, P>
  : never;

export type MatchHandler<I, P, R> =
  StaticCaptureShape<P> extends StaticNone
    ? (value: Possible<I, P>) => R
    : (selections: Selections<I, P>, value: Possible<I, P>) => R;
