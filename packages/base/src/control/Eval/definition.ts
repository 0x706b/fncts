export const EvalVariance = Symbol.for("fncts.Eval.Variance");
export type EvalVariance = typeof EvalVariance;

export const EvalTypeId = Symbol.for("@fncts/control/Eval");
export type EvalTypeId = typeof EvalTypeId;

export class EvalPrimitive {
  get [EvalTypeId](): EvalTypeId {
    return EvalTypeId;
  }
  declare [EvalVariance]: {
    readonly _A: (_: never) => never;
  };
  constructor(readonly _tag: unknown) {}
  readonly i0: unknown = undefined;
  readonly i1: unknown = undefined;
}

export type EvalOp<Tag extends number, Body = {}> = EvalPrimitive &
  Body & {
    _tag: Tag;
  };

/**
 * @@ type fncts.control.Eval
 * @@ companion fncts.control.EvalOps
 */
export interface Eval<A> {
  readonly [EvalTypeId]: EvalTypeId;
  readonly [EvalVariance]: {
    readonly _A: (_: never) => A;
  };
}

export const enum EvalTag {
  Value,
  Defer,
  FlatMap,
}

export interface Value extends EvalOp<
  EvalTag.Value,
  {
    readonly i0: any;
  }
> {}

export interface Defer extends EvalOp<
  EvalTag.Defer,
  {
    readonly i0: () => Primitive;
  }
> {}

export interface FlatMap extends EvalOp<
  EvalTag.FlatMap,
  {
    readonly i0: Primitive;
    readonly i1: (a: any) => Primitive;
  }
> {}

type Primitive = Value | Defer | FlatMap;

/**
 * @@ optimize remove
 */
export function concrete(_: Eval<any>): asserts _ is Primitive {
  //
}

/**
 * @@ unify fncts.control.Eval
 */
export function unifyEval<X extends Eval<any>>(self: X): Eval<[X] extends [Eval<infer A>] ? A : never> {
  return self;
}

/**
 * @@ static fncts.control.Eval is
 */
export function isEval(u: unknown): u is Eval<unknown> {
  return hasInheritedTypeId(u, EvalTypeId);
}
