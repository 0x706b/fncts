import { PurePrimitive, PureTag } from "@fncts/base/control/Pure/definition";

import { identity } from "../../data/function.js";

/**
 * @@ getter fncts.control.Pure absolve
 */
export function absolve<W, S1, S2, R, E, E1, A>(
  fa: Pure<W, S1, S2, R, E, Either<E1, A>>,
): Pure<W, S1, S2, R, E | E1, A> {
  return fa.flatMap((ea) => ea.match(Pure.failNow, Pure.succeedNow));
}

/**
 * @@ fluent fncts.control.Pure ap
 */
export function ap<R, E, B, W, S, A, R1, E1>(
  self: Pure<W, S, S, R, E, (a: A) => B>,
  fb: Pure<W, S, S, R1, E1, A>,
): Pure<W, S, S, R & R1, E | E1, B> {
  return self.crossWith(fb, (f, a) => f(a));
}

/**
 * @@ fluent fncts.control.Pure bimap
 */
export function bimap<W, S1, S2, R, E, A, G, B>(
  pab: Pure<W, S1, S2, R, E, A>,
  f: (e: E) => G,
  g: (a: A) => B,
): Pure<W, S1, S2, R, G, B> {
  return pab.matchPure(
    (e) => Pure.failNow(f(e)),
    (a) => Pure.succeedNow(g(a)),
  );
}

/**
 * Recovers from all errors.
 *
 * @@ fluent fncts.control.Pure catchAll
 */
export function catchAll<S2, R, A, W, S1, E, S3, R1, E1, B>(
  fa: Pure<W, S1, S2, R, E, A>,
  onFailure: (e: E) => Pure<W, S1, S3, R1, E1, B>,
): Pure<W, S1, S3, R | R1, E1, A | B> {
  return fa.matchPure(onFailure, Pure.succeedNow);
}

/**
 * @@ fluent fncts.control.Pure catchJust
 */
export function catchJust<S2, R, A, W, S1, E, S3, R1, E1, B>(
  fa: Pure<W, S1, S2, R, E, A>,
  f: (e: E) => Maybe<Pure<W, S1, S3, R1, E1, B>>,
): Pure<W, S1, S2 | S3, R | R1, E | E1, A | B> {
  return fa.catchAll((e) => f(e).getOrElse(fa));
}

/**
 * @@ fluent fncts.control.Pure contramapEnvironment
 */
export function contramapEnvironment<W, S1, S2, E, A, R0, R>(
  ma: Pure<W, S1, S2, R, E, A>,
  f: (r0: Environment<R0>) => Environment<R>,
): Pure<W, S1, S2, R0, E, A> {
  return Pure.environmentWithPure((r) => ma.provideEnvironment(f(r)));
}

/**
 * Transforms the initial state of this computation` with the specified
 * function.
 *
 * @@ fluent fncts.control.Pure contramapState
 */
export function contramapState<W, S2, R, E, A, S0, S1>(
  fa: Pure<W, S1, S2, R, E, A>,
  f: (s: S0) => S1,
): Pure<W, S0, S2, R, E, A> {
  return Pure.update(f).flatMap(() => fa);
}

/**
 * Returns a computation whose failure and success have been lifted into an
 * `Either`. The resulting computation cannot fail, because the failure case
 * has been exposed as part of the `Either` success case.
 *
 * @@ getter fncts.control.Pure either
 */
export function either<W, S1, S2, R, E, A>(fa: Pure<W, S1, S2, R, E, A>): Pure<W, S1, S1 | S2, R, never, Either<E, A>> {
  return fa.match(Either.left, Either.right);
}

/**
 * Erases the current log
 *
 * @@ getter fncts.control.Pure erase
 */
export function erase<W, S1, S2, R, E, A>(wa: Pure<W, S1, S2, R, E, A>): Pure<never, S1, S2, R, E, A> {
  return wa.mapLog(() => Conc.empty());
}

/**
 * @@ static fncts.control.PureOps fail
 */
export function fail<E>(e: Lazy<E>, __tsplusTrace?: string): Pure<never, unknown, never, never, E, never> {
  return Pure.failCause(Cause.fail(e()));
}

/**
 * @@ static fncts.control.PureOps failNow
 */
export function failNow<E>(e: E, __tsplusTrace?: string): Pure<never, unknown, never, never, E, never> {
  return Pure.failCauseNow(Cause.fail(e));
}

/**
 * @@ static fncts.control.PureOps failCause
 */
export function failCause<E>(
  cause: Lazy<Cause<E>>,
  __tsplusTrace?: string,
): Pure<never, unknown, never, never, E, never> {
  return Pure.defer(Pure.failCauseNow(cause()));
}

/**
 * @@ static fncts.control.PureOps failCauseNow
 */
export function failCauseNow<E>(cause: Cause<E>, __tsplusTrace?: string): Pure<never, unknown, never, never, E, never> {
  const z = new PurePrimitive(PureTag.Fail) as any;
  z.i0    = cause;
  return z;
}

/**
 * @@ getter fncts.control.Pure flatten
 */
export function flatten<W, S1, S2, R, E, A, W1, S3, R1, E1>(
  mma: Pure<W, S1, S2, R, E, Pure<W1, S2, S3, R1, E1, A>>,
): Pure<W | W1, S1, S3, R1 & R, E1 | E, A> {
  return mma.flatMap(identity);
}

/**
 * @@ static fncts.control.PureOps halt
 */
export function halt(defect: Lazy<unknown>, __tsplusTrace?: string): Pure<never, unknown, never, never, never, never> {
  return Pure.failCause(Cause.halt(defect()));
}

/**
 * @@ static fncts.control.PureOps haltNow
 */
export function haltNow(defect: unknown, __tsplusTrace?: string): Pure<never, unknown, never, never, never, never> {
  return Pure.failCauseNow(Cause.halt(defect));
}

/**
 * @@ getter fncts.control.Pure listen
 */
export function listen<W, S1, S2, R, E, A>(wa: Pure<W, S1, S2, R, E, A>): Pure<W, S1, S2, R, E, readonly [A, Conc<W>]> {
  return wa.matchLogCausePure(
    (_, e) => Pure.failCauseNow(e),
    (ws, a) => Pure.succeedNow([a, ws]),
  );
}

/**
 * @@ fluent fncts.control.Pure listens
 */
export function listens<S1, S2, R, E, A, W, B>(
  wa: Pure<W, S1, S2, R, E, A>,
  f: (log: Conc<W>) => B,
): Pure<W, S1, S2, R, E, readonly [A, B]> {
  return wa.listen.map(([a, ws]) => [a, f(ws)]);
}

/**
 * @@ fluent fncts.control.Pure mapError
 */
export function mapError<W, S1, S2, R, A, E, G>(
  pab: Pure<W, S1, S2, R, E, A>,
  f: (e: E) => G,
): Pure<W, S1, S2, R, G, A> {
  return pab.matchPure((e) => Pure.failNow(f(e)), Pure.succeedNow);
}

/**
 * Modifies the current log with the specified function
 *
 * @@ fluent fncts.control.Pure mapLog
 */
export function mapLog<S1, S2, R, E, A, W, W1>(
  wa: Pure<W, S1, S2, R, E, A>,
  f: (ws: Conc<W>) => Conc<W1>,
): Pure<W1, S1, S2, R, E, A> {
  const z = new PurePrimitive(PureTag.MapLog) as any;
  z.i0    = wa;
  z.i1    = f;
  return z;
}

/**
 * Modifies the current state with the specified function
 *
 * @@ fluent fncts.control.Pure mapState
 */
export function mapState<W, S1, R, E, A, S2, S3>(
  ma: Pure<W, S1, S2, R, E, A>,
  f: (s: S2) => S3,
): Pure<W, S1, S3, R, E, A> {
  return ma.transform((s, a) => [a, f(s)]);
}

/**
 * Folds over the failed or successful results of this computation to yield
 * a computation that does not fail, but succeeds with the value of the left
 * or right function passed to `match`.
 *
 * @@ fluent fncts.control.Pure match
 */
export function match<W, S1, S2, R, E, A, B, C>(
  fa: Pure<W, S1, S2, R, E, A>,
  onFailure: (e: E) => B,
  onSuccess: (a: A) => C,
): Pure<W, S1, S2, R, never, B | C> {
  return fa.matchPure(
    (e) => Pure.succeedNow(onFailure(e)),
    (a) => Pure.succeedNow(onSuccess(a)),
  );
}

/**
 * Recovers from errors by accepting one computation to execute for the case
 * of an error, and one computation to execute for the case of success.
 *
 * @@ fluent fncts.control.Pure matchPure
 */
export function matchPure<W, S1, R, S5, S2, E, A, W1, S3, R1, E1, B, W2, S4, R2, E2, C>(
  fa: Pure<W, S1, S2, R, E, A>,
  onFailure: (e: E) => Pure<W1, S5, S3, R1, E1, B>,
  onSuccess: (a: A) => Pure<W2, S2, S4, R2, E2, C>,
): Pure<W | W1 | W2, S1 & S5, S3 | S4, R | R1 | R2, E1 | E2, B | C> {
  return fa.matchCausePure((cause) => cause.failureOrCause.match(onFailure, Pure.failCauseNow), onSuccess);
}

/**
 * @@ fluent fncts.control.Pure matchCausePure
 */
export function matchCausePure<W, S1, R, S2, E, A, W1, S0, S3, R1, E1, B, W2, S4, R2, E2, C>(
  fa: Pure<W, S1, S2, R, E, A>,
  onFailure: (e: Cause<E>) => Pure<W1, S0, S3, R1, E1, B>,
  onSuccess: (a: A) => Pure<W2, S2, S4, R2, E2, C>,
): Pure<W | W1 | W2, S0 & S1, S3 | S4, R | R1 | R2, E1 | E2, B | C> {
  return fa.matchLogCausePure(
    (ws, e) => onFailure(e).mapLog((w1s) => ws.concat(w1s)),
    (ws, a) => onSuccess(a).mapLog((w2s) => ws.concat(w2s)),
  );
}

/**
 * @@ fluent fncts.control.Pure matchLogPure
 */
export function matchLogPure<S1, R, W, S5, S2, E, A, W1, S3, R1, E1, B, W2, S4, R2, E2, C>(
  fa: Pure<W, S1, S2, R, E, A>,
  onFailure: (ws: Conc<W>, e: E) => Pure<W1, S5, S3, R1, E1, B>,
  onSuccess: (ws: Conc<W>, a: A) => Pure<W2, S2, S4, R2, E2, C>,
): Pure<W | W1 | W2, S1 & S5, S3 | S4, R | R1 | R2, E1 | E2, B | C> {
  return fa.matchLogCausePure(
    (ws, cause) => cause.failureOrCause.match((e) => onFailure(ws, e), Pure.failCauseNow),
    onSuccess,
  );
}

/**
 * Recovers from errors by accepting one computation to execute for the case
 * of an error, and one computation to execute for the case of success. More powerful
 * than `matchCauseM` by providing the current state of the log as an argument in
 * each case
 *
 * @note the log is cleared after being provided
 *
 * @@ fluent fncts.control.Pure matchLogCausePure
 */
export function matchLogCausePure<S1, R, W, S2, E, A, W1, S0, S3, R1, E1, B, W2, S4, R2, E2, C>(
  fa: Pure<W, S1, S2, R, E, A>,
  onFailure: (ws: Conc<W>, e: Cause<E>) => Pure<W1, S0, S3, R1, E1, B>,
  onSuccess: (ws: Conc<W>, a: A) => Pure<W2, S2, S4, R2, E2, C>,
): Pure<W1 | W2, S0 & S1, S3 | S4, R & R1 & R2, E1 | E2, B | C> {
  const z = new PurePrimitive(PureTag.Match) as any;
  z.i0    = fa;
  z.i1    = onFailure;
  z.i2    = onSuccess;
  return z;
}

/**
 * Constructs a computation that may fail from the specified modify function.
 *
 * @@ static fncts.control.PureOps modifyEither
 */
export function modifyEither<S1, S2, E, A>(
  f: (s: S1) => Either<E, readonly [A, S2]>,
): Pure<never, S1, S2, never, E, A> {
  return Pure.get<S1>()
    .map(f)
    .flatMap((r) => r.match(Pure.failNow, ([a, s2]) => Pure.succeedNow(a).mapState(() => s2)));
}

/**
 * @@ fluent fncts.control.Pure orElse
 */
export function orElse<W, S2, R, E, A, S1, W1, S3, R1, E1, A1>(
  fa: Pure<W, S1, S2, R, E, A>,
  fb: Lazy<Pure<W1, S1, S3, R1, E1, A1>>,
): Pure<W | W1, S1, S2 | S3, R | R1, E | E1, A | A1> {
  return fa.matchPure(() => fb(), Pure.succeedNow);
}

/**
 * Executes this computation and returns its value, if it succeeds, but
 * otherwise executes the specified computation.
 *
 * @@ fluent fncts.control.Pure orElseEither
 */
export function orElseEither<S1, S2, R, E, A, W, S3, S4, R1, E1, A1>(
  fa: Pure<W, S1, S2, R, E, A>,
  that: Lazy<Pure<W, S3, S4, R1, E1, A1>>,
): Pure<W, S1 & S3, S2 | S4, R | R1, E1, Either<A, A1>> {
  return fa.matchPure(
    () => that().map(Either.right),
    (a) => Pure.succeedNow(Either.left(a)),
  );
}

/**
 * Repeats this computation the specified number of times (or until the first failure)
 * passing the updated state to each successive repetition.
 *
 * @@ fluent fncts.control.Pure repeatN
 */
export function repeatN<W, S1, S2 extends S1, R, E, A>(
  ma: Pure<W, S1, S2, R, E, A>,
  n: number,
): Pure<W, S1, S2, R, E, A> {
  return ma.flatMap((a) => (n <= 0 ? Pure.succeedNow(a) : ma.repeatN(n - 1)));
}

/**
 * Repeats this computation until its value satisfies the specified predicate
 * (or until the first failure) passing the updated state to each successive repetition.
 *
 * @@ fluent fncts.control.Pure repeatUntil
 */
export function repeatUntil<W, S1, S2 extends S1, R, E, A>(
  ma: Pure<W, S1, S2, R, E, A>,
  p: Predicate<A>,
): Pure<W, S1, S2, R, E, A> {
  return ma.flatMap((a) => (p(a) ? Pure.succeedNow(a) : ma.repeatUntil(p)));
}

/**
 * @@ fluent fncts.control.Pure tap
 */
export function tap<W, S1, R, E, S2, A, W1, S3, R1, E1, B>(
  ma: Pure<W, S1, S2, R, E, A>,
  f: (a: A) => Pure<W1, S2, S3, R1, E1, B>,
): Pure<W | W1, S1, S3, R1 & R, E1 | E, A> {
  return ma.flatMap((a) => f(a).map(() => a));
}

/**
 * @@ static fncts.control.PureOps tell
 */
export function tell<W>(w: W): Pure<W, unknown, never, never, never, void> {
  return Pure.tellAll(Conc.single(w));
}

/**
 * @@ static fncts.control.PureOps tellAll
 */
export function tellAll<W>(ws: Conc<W>): Pure<W, unknown, never, never, never, void> {
  const z = new PurePrimitive(PureTag.Tell) as any;
  z.i0    = ws;
  return z;
}

/**
 * Like `map`, but also allows the state to be modified.
 *
 * @@ fluent fncts.control.Pure transform
 */
export function transform<W, S1, R, E, S2, A, S3, B>(
  ma: Pure<W, S1, S2, R, E, A>,
  f: (s: S2, a: A) => readonly [B, S3],
): Pure<W, S1, S3, R, E, B> {
  return ma.flatMap((a) => Pure.modify((s) => f(s, a)));
}

/**
 * @@ fluent fncts.control.Pure write
 */
export function write<W, S1, S2, R, E, A, W1>(ma: Pure<W, S1, S2, R, E, A>, w: W1): Pure<W | W1, S1, S2, R, E, A> {
  return ma.writeAll(Conc.single(w));
}

/**
 * @@ fluent fncts.control.Pure writeAll
 */
export function writeAll<W, S1, S2, R, E, A, W1>(
  ma: Pure<W, S1, S2, R, E, A>,
  log: Conc<W1>,
): Pure<W | W1, S1, S2, R, E, A> {
  return ma.mapLog((ws) => ws.concat(log));
}

/**
 * @@ fluent fncts.control.Pure zip
 */
export function zip<W, S1, R, E, A, S2, W1, S3, Q, D, B>(
  fa: Pure<W, S1, S2, R, E, A>,
  fb: Pure<W1, S2, S3, Q, D, B>,
): Pure<W | W1, S1, S3, Q & R, D | E, Zipped.Make<A, B>> {
  return fa.zipWith(fb, (a, b) => Zipped(a, b));
}

/**
 * @@ fluent fncts.control.Pure zipFirst
 */
export function zipFirst<W, S1, R, E, A, S2, W1, S3, Q, D, B>(
  fa: Pure<W, S1, S2, R, E, A>,
  fb: Pure<W1, S2, S3, Q, D, B>,
): Pure<W | W1, S1, S3, Q & R, D | E, A> {
  return fa.zipWith(fb, (a, _) => a);
}

/**
 * @@ fluent fncts.control.Pure zipSecond
 */
export function zipSecond<W, S1, R, E, A, S2, W1, S3, Q, D, B>(
  fa: Pure<W, S1, S2, R, E, A>,
  fb: Pure<W1, S2, S3, Q, D, B>,
): Pure<W | W1, S1, S3, Q & R, D | E, B> {
  return fa.zipWith(fb, (_, b) => b);
}

/**
 * @@ fluent fncts.control.Pure zipWith
 */
export function zipWith<W, S1, R, E, S2, A, W1, S3, R1, E1, B, C>(
  fa: Pure<W, S1, S2, R, E, A>,
  fb: Pure<W1, S2, S3, R1, E1, B>,
  f: (a: A, b: B) => C,
): Pure<W | W1, S1, S3, R1 & R, E1 | E, C> {
  return fa.flatMap((a) => fb.map((b) => f(a, b)));
}
