import type { TRef } from "../TRef.js";

/**
 * @@ type fncts.io.TFuture
 */
export interface TFuture<E, A> extends Newtype<
  {
    readonly TFuture: unique symbol;
  },
  TRef<Maybe<Either<E, A>>>
> {}

/**
 * @@ type fncts.io.TFutureOps
 */
export interface TFutureOps extends NewtypeIso2<TFuture> {}

export const TFuture: TFutureOps = Newtype.iso2<TFuture>();
