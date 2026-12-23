import type { Nullable } from "@fncts/base/types";

/**
 * @@ static fncts.MaybeOps fromNullable
 */
export function fromNullable<A>(a: Nullable<A>): Maybe<NonNullable<A>> {
  return a == null ? Nothing() : Just(a as NonNullable<A>);
}

/**
 * @@ static fncts.MaybeOps fromNullableK
 */
export function fromNullableK<P extends ReadonlyArray<unknown>, A>(f: (...params: P) => Nullable<A>) {
  return (...params: P): Maybe<NonNullable<A>> => Maybe.fromNullable(f(...params));
}

/**
 * @@ static fncts.MaybeOps fromPredicate
 */
export function fromPredicate<A>(a: A, p: Predicate<A>): Maybe<A>;
export function fromPredicate<A, B extends A>(a: A, p: Refinement<A, B>): Maybe<A>;
export function fromPredicate<A>(a: A, p: Predicate<A>): Maybe<A> {
  return p(a) ? Just(a) : Nothing();
}
/**
 * @@ static fncts.MaybeOps just
 * @@ static fncts.JustOps __call
 */
export function just<A>(a: A, __tsplusTrace?: string): Maybe<A> {
  return new Just(a, __tsplusTrace);
}
/**
 * @@ static fncts.MaybeOps nothing
 * @@ static fncts.NothingOps __call
 */
export function nothing<A = never>(__tsplusTrace?: string): Maybe<A> {
  return new Nothing(__tsplusTrace);
}

/**
 * @@ static fncts.MaybeOps partial
 */
export function partial<P extends ReadonlyArray<unknown>, A>(f: (miss: () => never) => (...params: P) => A) {
  return (...params: P): Maybe<A> => {
    try {
      return Just(f(raisePartial)(...params));
    } catch (e) {
      if (e instanceof PartialException) {
        return Nothing();
      }
      throw e;
    }
  };
}

class PartialException {
  readonly _tag = "PartialException";
}

function raisePartial(): never {
  throw new PartialException();
}

/**
 * @@ static fncts.MaybeOps tryCatch
 */
export function tryCatch<A>(thunk: () => A): Maybe<A> {
  try {
    return Just(thunk());
  } catch {
    return Nothing();
  }
}

/**
 * @@ static fncts.MaybeOps tryCatchK
 */
export function tryCatchK<P extends ReadonlyArray<unknown>, A>(f: (...params: P) => A) {
  return (...params: P): Maybe<A> => tryCatch(() => f(...params));
}
