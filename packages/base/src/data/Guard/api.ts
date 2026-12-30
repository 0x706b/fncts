import type { Brand, Validation } from "@fncts/base/data/Branded";
import type { Check, Union } from "@fncts/typelevel";
import type { Literal } from "@fncts/typelevel/Any";
import type { OptionalKeys, RequiredKeys } from "@fncts/typelevel/Object";

import { Guard } from "@fncts/base/data/Guard/definition";
import { AssertionError } from "@fncts/base/util/assert";
import { isNull, isRecord, isSymbol, isUndefined } from "@fncts/base/util/predicates";

/**
 * @@ fluent fncts.Guard __call
 */
export function is<A>(self: Guard<A>, u: unknown): u is A {
  return self.is(u);
}

/**
 * @@ fluent fncts.Guard refine
 * @@ operator fncts.Guard &&
 */
export function refine<A, B extends A>(self: Guard<A>, refinement: Refinement<A, B>): Guard<B>;
export function refine<A>(self: Guard<A>, predicate: Predicate<A>): Guard<A>;
export function refine<A>(self: Guard<A>, predicate: Predicate<A>): Guard<A> {
  return Guard(self.is && predicate);
}

/**
 * @@ fluent fncts.Guard assert
 */
export function assert<A>(self: Guard<A>, u: unknown): asserts u is A {
  if (!self.is(u)) {
    throw new AssertionError("Guard check failed");
  }
}

/**
 * @@ static fncts.GuardOps unknown
 */
export const unknown: Guard<unknown> = Guard((_): _ is unknown => true);

/**
 * @@ static fncts.GuardOps undefined
 */
export const _undefined: Guard<undefined> = Guard(isUndefined);

/**
 * @@ static fncts.GuardOps null
 */
export const _null: Guard<null> = Guard(isNull);

/**
 * @@ static fncts.GuardOps string
 */
export const string: Guard<string> = String.Guard;

/**
 * @@ static fncts.GuardOps number
 */
export const number: Guard<number> = Number.Guard;

/**
 * @@ static fncts.GuardOps boolean
 */
export const boolean: Guard<boolean> = Boolean.Guard;

/**
 * @@ static fncts.GuardOps bigint
 */
export const bigint: Guard<bigint> = BigInt.Guard;

/** @@ static fncts.GuardOps symbol */
export const symbol: Guard<symbol> = Guard(isSymbol);

type Exact<A, T> = [A] extends [T] ? ([T] extends [A] ? [] : never) : never;

/** @@ derive fncts.Guard<_> 5 */
export function deriveString<A>(..._: Exact<A, string>): Guard<A> {
  return unsafeCoerce(string);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveNumber<A>(..._: Exact<A, number>): Guard<A> {
  return unsafeCoerce(number);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveBoolean<A>(..._: Exact<A, boolean>): Guard<A> {
  return unsafeCoerce(boolean);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveBigInt<A>(..._: Exact<A, bigint>): Guard<A> {
  return unsafeCoerce(bigint);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveSymbol<A>(..._: Exact<A, symbol>): Guard<A> {
  return unsafeCoerce(symbol);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveNull<A>(..._: Exact<A, null>): Guard<A> {
  return unsafeCoerce(_null);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveUndefined<A>(..._: Exact<A, undefined>): Guard<A> {
  return unsafeCoerce(_undefined);
}

/** @@ derive fncts.Guard<_> 5 */
export function deriveUnknown<A>(..._: Exact<A, unknown>): Guard<A> {
  return unsafeCoerce(unknown);
}

/**
 * @@ static fncts.GuardOps object
 */
export const object: Guard<{}> = Object.Guard;

/**
 * @@ static fncts.GuardOps nullable
 */
export function nullable<A>(base: Guard<A>): Guard<A | null | undefined> {
  return deriveUnion(base, _null, _undefined);
}

/**
 * @@ derive fncts.Guard lazy
 * @@ static fncts.GuardOps lazy
 */
export function deriveLazy<A>(f: (_: Guard<A>) => Guard<A>): Guard<A> {
  let cached: Guard<A> | undefined;
  const guard: Guard<A> = Guard((u: unknown): u is A => {
    if (!cached) {
      cached = f(guard);
    }
    return cached.is(u);
  });
  return guard;
}

/**
 * @@ derive fncts.Guard<_> 10
 */
export function deriveEmptyObject<A extends {}>(
  ..._: Check<Check.IsEqual<A, {}>> extends Check.True ? [] : never
): Guard<A> {
  return Guard((u): u is A => typeof u === "object" && u !== null);
}

/**
 * @@ derive fncts.Guard<_> 20
 */
export function deriveLiteral<A extends string | number | boolean>(
  ...[value]: Check<Check.IsLiteral<A> & Check.Not<Check.IsUnion<A>>> extends Check.True ? [value: A] : never
): Guard<A> {
  return Guard((u): u is A => u === value);
}

/**
 * @@ static fncts.GuardOps literal
 */
export function literal<A extends Literal>(value: A): Guard<A> {
  return Guard((u): u is A => u === value);
}

/**
 * @@ derive fncts.Guard<_> 20
 */
export function deriveStruct<A extends Record<string, any>>(
  ...[requiredFields, optionalFields]: Check<Check.IsStruct<A>> extends Check.True
    ? [
        ...[
          requiredFields: {
            [k in RequiredKeys<A>]: Guard<A[k]>;
          },
        ],
        ...([OptionalKeys<A>] extends [never]
          ? []
          : [
              optionalFields: {
                [k in OptionalKeys<A>]: Guard<Exclude<A[k], undefined>>;
              },
            ]),
      ]
    : never
): Guard<A> {
  return fieldGuard(requiredFields, optionalFields);
}

type Fields = Record<PropertyKey, Guard<unknown>>;

function fieldGuard<A>(required: Fields, optional: Fields = {}): Guard<A> {
  const requiredKeys = Reflect.ownKeys(required);
  const optionalKeys = Reflect.ownKeys(optional);
  return Guard((u): u is A => {
    if (!isRecord(u)) {
      return false;
    }
    for (const key of requiredKeys) {
      if (!Object.prototype.hasOwnProperty.call(u, key) || !required[key]!.is(u[key])) {
        return false;
      }
    }
    for (const key of optionalKeys) {
      if (Object.prototype.hasOwnProperty.call(u, key)) {
        const value = u[key];
        if (value !== undefined && !optional[key]!.is(value)) {
          return false;
        }
      }
    }
    return true;
  });
}

/**
 * @@ static fncts.GuardOps struct
 */
export function struct<A extends Record<string, any>>(fields: { [K in keyof A]: Guard<A[K]> }): Guard<A> {
  return fieldGuard(fields);
}

/**
 * @@ static fncts.GuardOps partial
 */
export function partial<A extends Record<string, any>>(fields: { [K in keyof A]: Guard<A[K]> }): Guard<Partial<A>> {
  return fieldGuard({}, fields);
}

/**
 * @@ derive fncts.Guard<|> 30
 * @@ static fncts.GuardOps union
 */
export function deriveUnion<A extends unknown[]>(
  ...members: {
    [K in keyof A]: Guard<A[K]>;
  }
): Guard<A[number]> {
  return Guard((u): u is A[number] => {
    for (const member of members) {
      if (member.is(u)) {
        return true;
      }
    }
    return false;
  });
}

/**
 * @@ derive fncts.Guard[fncts.Array]<_> 10
 */
export function deriveArray<A extends Array<any>>(
  ...[element]: [A] extends [Array<infer _A>]
    ? Check<Check.IsEqual<A, Array<_A>>> extends Check.True
      ? [element: Guard<_A>]
      : never
    : never
): Guard<A> {
  return arrayGuard(element, false) as Guard<A>;
}

function arrayGuard<A>(element: Guard<A>, nonEmpty: boolean): Guard<Array<A>> {
  return Guard((u): u is Array<A> => {
    if (!Array.isArray(u) || (nonEmpty && u.length === 0)) {
      return false;
    }
    for (let i = 0; i < u.length; i++) {
      if (!element.is(u[i])) {
        return false;
      }
    }
    return true;
  });
}

/**
 * @@ static fncts.GuardOps array
 * @@ static fncts.ArrayOps Guard
 */
export function array<A>(base: Guard<A>): Guard<Array<A>> {
  return arrayGuard(base, false);
}

/**
 * @@ derive fncts.Guard[fncts.ReadonlyArray]<_> 10
 */
export const deriveReadonlyArray: <A extends ReadonlyArray<any>>(
  ...[element]: [A] extends [ReadonlyArray<infer _A>]
    ? Check<Check.IsEqual<A, ReadonlyArray<_A>>> extends Check.True
      ? [element: Guard<_A>]
      : never
    : never
) => Guard<A> = unsafeCoerce(deriveArray);

/**
 * @@ static fncts.GuardOps readonlyArray
 * @@ static fncts.ReadonlyArrayOps Guard
 */
export function readonlyArray<A>(base: Guard<A>): Guard<ReadonlyArray<A>> {
  return arrayGuard(base, false);
}

/**
 * @@ derive fncts.Guard<_> 15
 */
export function deriveRecord<A extends Record<PropertyKey, any>>(
  ...[_, value]: Check<Check.IsRecord<A>> extends Check.True ? [key: Guard<keyof A>, value: Guard<A[keyof A]>] : never
): Guard<A> {
  return recordGuard(value, true);
}

/**
 * @@ derive fncts.Guard<_> 15
 */
export function deriveDictionary<A extends Record<string, any>>(
  ...[value]: Check<Check.IsDictionary<A>> extends Check.True ? [value: Guard<A[keyof A]>] : never
): Guard<A> {
  return recordGuard(value, false);
}

function recordGuard<A>(value: Guard<unknown>, includeSymbols: boolean): Guard<A> {
  return Guard((u): u is A => {
    if (!isRecord(u)) {
      return false;
    }
    for (const key of Object.keys(u)) {
      if (!value.is(u[key])) {
        return false;
      }
    }
    if (includeSymbols) {
      for (const key of Object.getOwnPropertySymbols(u)) {
        if (!value.is(u[key])) {
          return false;
        }
      }
    }
    return true;
  });
}

/**
 * @@ static fncts.GuardOps record
 */
export function record<A>(codomain: Guard<A>): Guard<Record<PropertyKey, A>> {
  return recordGuard(codomain, true);
}

/**
 * @@ derive fncts.Guard[fncts.ReadonlyNonEmptyArray]<_> 10
 */
export function deriveReadonlyNonEmptyArray<A extends ReadonlyNonEmptyArray<any>>(
  ...[elem]: [A] extends [ReadonlyNonEmptyArray<infer _A>] ? [elem: Guard<_A>] : never
): Guard<A> {
  return arrayGuard(elem, true) as unknown as Guard<A>;
}

/**
 * @@ derive fncts.Guard[fncts.Conc]<_> 10
 */
export function deriveConc<A extends Conc<any>>(
  ...[elem]: [A] extends [Conc<infer _A>] ? [elem: Guard<_A>] : never
): Guard<A> {
  return Guard((u): u is A => {
    if (Conc.is(u)) {
      return u.every(elem.is);
    }
    return false;
  });
}

/**
 * @@ static fncts.GuardOps conc
 */
export function conc<A>(base: Guard<A>): Guard<Conc<A>> {
  return Derive();
}

/**
 * A branded guard is assignable to its base guard, but cannot serve as its own base.
 * @@ derive fncts.Guard<_> 10 no-recursion
 */
export function deriveValidation<A extends Brand.Valid<any, any>>(
  ...[base, brands]: Check<Brand.IsValidated<A>> extends Check.True
    ? [
        base: Guard<Brand.Unbranded<A>>,
        brands: {
          [K in keyof A[Brand.valid] & string]: Validation<A[Brand.valid][K], K>;
        },
      ]
    : never
): Guard<A> {
  const validations = Object.values(brands) as ReadonlyArray<Validation<A, any>>;
  return Guard((u): u is A => base.is(u) && validations.every((brand) => brand.validate(u as A)));
}

type ValidationBrands<A, B extends ReadonlyArray<Validation<A, any>>> = Union.IntersectionOf<
  { [K in keyof B]: B[K] extends Validation<A, infer S> ? Brand.Valid<A, S> : never }[number]
>;

/**
 * @@ static fncts.GuardOps validation
 */
export function validation<A, B extends ReadonlyArray<Validation<A, any>>, T extends A = A>(
  base: Guard<T>,
  ...validations: B & ReadonlyArray<Validation<A, any>>
): Guard<T & ValidationBrands<A, B>> {
  return Guard((u): u is T & ValidationBrands<A, B> => {
    if (!base.is(u)) {
      return false;
    }
    for (const validation of validations) {
      if (!validation.validate(u)) {
        return false;
      }
    }
    return true;
  });
}

type TupleReq<A extends ReadonlyArray<unknown>> = A extends readonly [infer H, ...infer T]
  ? [Guard<H>, ...TupleReq<T>]
  : [];

type TupleOpt<A extends ReadonlyArray<unknown>> = A extends readonly [unknown, ...infer T]
  ? TupleOpt<T>
  : TupleReq<Required<A>>;

/**
 * @@ derive fncts.Guard<_> 10
 */
export function deriveTupleParts<A extends ReadonlyArray<unknown>>(
  ...[required, optional]: Check<Check.IsTuple<A>> extends Check.True
    ? [required: TupleReq<A>, optional: TupleOpt<A>]
    : never
): Guard<A> {
  return tupleGuard(required, optional);
}

export function deriveTuple<A extends ReadonlyArray<unknown>>(
  ...[components]: Check<Check.IsTuple<A>> extends Check.True ? [components: { [K in keyof A]: Guard<A[K]> }] : never
): Guard<A> {
  return tupleGuard(components);
}

function tupleGuard<A>(
  required: ReadonlyArray<Guard<unknown>>,
  optional: ReadonlyArray<Guard<unknown>> = [],
): Guard<A> {
  return Guard((u): u is A => {
    if (!Array.isArray(u) || u.length < required.length || u.length > required.length + optional.length) {
      return false;
    }
    for (let i = 0; i < required.length; i++) {
      if (!required[i]!.is(u[i])) {
        return false;
      }
    }
    for (let i = required.length; i < u.length; i++) {
      const value = u[i];
      if (value !== undefined && !optional[i - required.length]!.is(value)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * @@ static fncts.GuardOps tuple
 */
export function tuple<A extends ReadonlyArray<unknown>>(...components: { [K in keyof A]: Guard<A[K]> }): Guard<A> {
  return tupleGuard(components as [never]).unsafeCoerce();
}
