import type { Union } from "@fncts/typelevel";
import type { OptionalKeys, RequiredKeys } from "@fncts/typelevel/Object";

import { ownKeys } from "@fncts/schema/utils";

import { makeMaybeFieldsStruct } from "./api.js";

/**
 * @@ derive fncts.schema.Schema<_> 10
 */
export function deriveValidation<A extends Brand.Valid<any, any>>(
  ...[base, brands]: Check<Brand.IsValidated<A>> extends Check.True
    ? [
        base: Schema<Brand.Unbranded<A>>,
        brands: {
          [K in keyof A[Brand.valid] & string]: Validation<A[Brand.valid][K], K>;
        },
      ]
    : never
): Schema<A> {
  const validations = Vector.from(Object.values(brands));
  return Schema.fromAST(
    AST.createValidation(base.ast, validations, base.ast.annotations.annotate(ASTAnnotation.Brand, validations)),
  );
}

/**
 * @@ derive fncts.schema.Schema<_> 20
 */
export function deriveLiteral<A extends LiteralValue>(
  ...[value]: Check<Check.IsLiteral<A> & Check.Not<Check.IsUnion<A>>> extends Check.True ? [value: A] : never
): Schema<A> {
  return Schema.literal(value);
}

type MaybeKeys<A> = { [K in keyof A]-?: A[K] extends Maybe<any> ? K : never }[keyof A];

type IndexSignatures<A extends Record<PropertyKey, any>> = Union.ListOf<
  {
    [K in keyof A]-?: Check<Check.IsLiteral<K>> extends Check.True ? never : { key: Schema<K>; value: Schema<A[K]> };
  }[keyof A]
>;

/**
 * @@ derive fncts.schema.Schema<_> 20
 */
export function deriveStruct<A extends Record<string, any>>(
  ...[requiredFields, optionalFields, maybeFields, indexSchema]: Check<
    Check.IsStruct<A> & Check.Not<Check.Extends<number, keyof A>>
  > extends Check.True
    ? [
        ...[
          requiredFields: {
            [
              k in Exclude<RequiredKeys<A>, MaybeKeys<A>> as Check<Check.IsLiteral<k>> extends Check.True ? k : never
            ]: Schema<A[k]>;
          },
        ],
        ...([OptionalKeys<A>] extends [never]
          ? [optionalFields: {}]
          : [
              optionalFields: {
                [k in OptionalKeys<A> as Check<Check.IsLiteral<k>> extends Check.True ? k : never]: Schema<A[k]>;
              },
            ]),
        ...([MaybeKeys<A>] extends [never]
          ? [maybeFields: {}]
          : [
              maybeFields: {
                [k in MaybeKeys<A> as Check<Check.IsLiteral<k>> extends Check.True ? k : never]: [A[k]] extends [
                  Maybe<infer _A>,
                ]
                  ? Schema<_A>
                  : never;
              },
            ]),
        ...[indexSchema: IndexSignatures<A>],
      ]
    : never
): Schema<A> {
  const maybeFieldsKeys: Vector<PropertyKey> = ownKeys(maybeFields);
  let propertySignatures                     = ownKeys(requiredFields).map((key) =>
    // @ts-expect-error
    AST.createPropertySignature(key, requiredFields[key]!.ast, false, true),
  );
  const indexSignatures = Vector.from(
    (indexSchema as ReadonlyArray<{ key: Schema<any>; value: Schema<any> }>).map(({ key, value }) =>
      AST.createIndexSignature(key.ast as any, value.ast, false),
    ),
  );

  if (optionalFields) {
    propertySignatures = propertySignatures.concat(
      // @ts-expect-error
      ownKeys(optionalFields).map((key) => AST.createPropertySignature(key, optionalFields[key]!.ast, true, true)),
    );
  }

  const maybeEntries = maybeFieldsKeys.map(
    (key) =>
      // @ts-expect-error
      [key, maybeFields[key]!] as const,
  );
  return makeMaybeFieldsStruct(propertySignatures, maybeEntries.toArray, indexSignatures);
}

type TupleReq<A extends ReadonlyArray<any>> = A extends readonly [infer H, ...infer T]
  ? [Schema<H>, ...TupleReq<T>]
  : [];

type TupleOpt<A extends ReadonlyArray<any>> = A extends readonly [any, ...infer T]
  ? TupleOpt<T>
  : TupleReq<Required<A>>;

/**
 * @@ derive fncts.schema.Schema<_> 10
 */
export function deriveTuple<A extends ReadonlyArray<any>>(
  ...[required, optional]: Check<Check.IsTuple<A>> extends Check.True
    ? [required: TupleReq<A>, optional: TupleOpt<A>]
    : never
): Schema<A> {
  const elements = Vector.from(required.map((s) => AST.createElement(s.ast, false))).concat(
    Vector.from(optional.map((s) => AST.createElement(Schema.union(Schema.undefined, s).ast, true))),
  );
  return Schema.fromAST(AST.createTuple(elements, Nothing(), true));
}

/**
 * @@ derive fncts.schema.Schema lazy
 */
export function deriveLazy<A>(f: (_: Schema<A>) => Schema<A>): Schema<A> {
  let cached: AST | undefined;
  const ast = AST.createLazy(() => {
    if (!cached) {
      cached = f(Schema.fromAST(ast)).ast;
    }
    return cached;
  });
  return Schema.fromAST(ast);
}

/**
 * @@ derive fncts.schema.Schema[fncts.ReadonlyArray]<_> 10
 */
export function deriveReadonlyArray<A extends ReadonlyArray<any>>(
  ...[element]: [A] extends [ReadonlyArray<infer _A>]
    ? Check<Check.IsEqual<A, ReadonlyArray<_A>>> extends Check.True
      ? [element: Schema<_A>]
      : never
    : never
): Schema<A> {
  return Schema.array(element) as unknown as Schema<A>;
}

/**
 * @@ derive fncts.schema.Schema[fncts.Array]<_> 10
 */
export function deriveArray<A extends Array<any>>(
  ...[element]: [A] extends [Array<infer _A>]
    ? Check<Check.IsEqual<A, Array<_A>>> extends Check.True
      ? [element: Schema<_A>]
      : never
    : never
): Schema<A> {
  return Schema.mutableArray(element) as unknown as Schema<A>;
}

/**
 * @@ derive fncts.schema.Schema<_> 15
 */
export function deriveRecord<A extends Record<string | symbol, any>>(
  ...[keySchema, valueSchema]: [A] extends [Record<infer X extends string | symbol, infer Y>]
    ? Check<
        Check.Not<Check.IsUnion<A>> &
          Check.IsEqual<A, Record<X, Y>> &
          (
            | Check.Extends<Extract<X, symbol>, never>
            | Check.Extends<symbol, X>
            | Check.Extends<string, X>
            | Check.Not<Check.Extends<Extract<X, Brand.Valid<any, any>>, never>>
          )
      > extends Check.True
      ? [keySchema: Schema<X>, valueSchema: Schema<Y>]
      : never
    : never
): Schema<A> {
  return Schema.record(keySchema, valueSchema) as Schema<A>;
}
