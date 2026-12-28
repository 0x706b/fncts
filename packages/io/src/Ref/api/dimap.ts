import type { PRef } from "../definition.js";

/**
 * Transforms the `set` value of the `Ref` with the specified function.
 *
 * @@ fluent fncts.io.Ref contramap
 * @@ fluent fncts.io.Ref.Synchronized contramap
 */
export function contramap<RA, RB, EA, EB, B, A, C>(
  self: PRef<RA, RB, EA, EB, A, B>,
  f: (_: C) => A,
  __tsplusTrace?: string,
): PRef<RA, RB, EA, EB, C, B> {
  return self.contramapEither((c) => Either.right(f(c)));
}

/**
 * Transforms the `set` value of the `Ref` with the specified fallible
 * function.
 *
 * @@ fluent fncts.io.Ref contramapEither
 * @@ fluent fncts.io.Ref.Synchronized contramapEither
 */
export function contramapEither<RA, RB, EA, EB, B, A, EC, C>(
  self: PRef<RA, RB, EA, EB, A, B>,
  f: (_: C) => Either<EC, A>,
  __tsplusTrace?: string,
): PRef<RA, RB, EC | EA, EB, C, B> {
  return self.dimapEither(f, Either.right);
}

/**
 * Transforms both the `set` and `get` values of the `Ref` with the
 * specified functions.
 *
 * @@ fluent fncts.io.Ref dimap
 * @@ fluent fncts.io.Ref.Synchronized dimap
 */
export function dimap<RA, RB, EA, EB, A, B, C, D>(
  self: PRef<RA, RB, EA, EB, A, B>,
  f: (_: C) => A,
  g: (_: B) => D,
  __tsplusTrace?: string,
): PRef<RA, RB, EA, EB, C, D> {
  return self.dimapEither(
    (c) => Either.right(f(c)),
    (b) => Either.right(g(b)),
  );
}

/**
 * Transforms both the `set` and `get` values of the `Ref` with the
 * specified fallible functions.
 *
 * @@ fluent fncts.io.Ref dimapEither
 * @@ fluent fncts.io.Ref.Synchronized dimapEither
 */
export function dimapEither<RA, RB, EA, EB, A, B, C, EC, D, ED>(
  ref: PRef<RA, RB, EA, EB, A, B>,
  f: (_: C) => Either<EC, A>,
  g: (_: B) => Either<ED, D>,
  __tsplusTrace?: string,
): PRef<RA, RB, EC | EA, ED | EB, C, D> {
  return ref.match(
    (ea: EA | EC) => ea,
    (eb: EB | ED) => eb,
    f,
    g,
  );
}

/**
 * Transforms both the `set` and `get` errors of the `Ref` with the
 * specified functions.
 *
 * @@ fluent fncts.io.Ref dimapError
 * @@ fluent fncts.io.Ref.Synchronized dimapError
 */
export function dimapError<RA, RB, A, B, EA, EB, EC, ED>(
  ref: PRef<RA, RB, EA, EB, A, B>,
  f: (_: EA) => EC,
  g: (_: EB) => ED,
  __tsplusTrace?: string,
): PRef<RA, RB, EC, ED, A, B> {
  return ref.match(f, g, Either.right, Either.right);
}

/**
 * Transforms the `get` value of the `Ref` with the specified fallible
 * function.
 *
 * @@ fluent fncts.io.Ref mapEither
 * @@ fluent fncts.io.Ref.Synchronized mapEither
 */
export function mapEither<RA, RB, EA, EB, A, B, EC, C>(
  ref: PRef<RA, RB, EA, EB, A, B>,
  f: (_: B) => Either<EC, C>,
  __tsplusTrace?: string,
): PRef<RA, RB, EA, EC | EB, A, C> {
  return ref.dimapEither(Either.right, f);
}

/**
 * Transforms the `get` value of the `Ref` with the specified function.
 *
 * @@ fluent fncts.io.Ref map
 * @@ fluent fncts.io.Ref.Synchronized map
 */
export function map<RA, RB, EA, EB, A, B, C>(
  ref: PRef<RA, RB, EA, EB, A, B>,
  f: (_: B) => C,
  __tsplusTrace?: string,
): PRef<RA, RB, EA, EB, A, C> {
  return ref.mapEither((b) => Either.right(f(b)));
}
