/**
 * @@ fluent fncts.io.IO timeoutTo
 */
export function timeoutTo<R, E, A, B, B1>(
  self: IO<R, E, A>,
  duration: Lazy<Duration>,
  b: Lazy<B>,
  f: (a: A) => B1,
  __tsplusTrace?: string,
): IO<R, E, B | B1> {
  return IO.fiberIdWith((parentFiberId) =>
    self.raceFibersWith(
      IO.sleep(duration).interruptible,
      (winner, loser) =>
        winner.await.flatMap((exit) =>
          exit.match(
            (cause) => loser.interruptAs(parentFiberId) > IO.refailCause(cause),
            (a) => winner.inheritAll > loser.interruptAs(parentFiberId).as(f(a)),
          ),
        ),
      (winner, loser) =>
        winner.await.flatMap((exit) =>
          exit.match(
            (cause) => loser.interruptAs(parentFiberId) > IO.refailCause(cause),
            () => winner.inheritAll > loser.interruptAs(parentFiberId).as(b),
          ),
        ),
      null,
      FiberScope.global,
    ),
  );
}

/**
 * @@ fluent fncts.io.IO timeoutFail
 */
export function timeoutFail<R, E, A, E1>(self: IO<R, E, A>, duration: Lazy<Duration>, b: Lazy<E1>): IO<R, E | E1, A> {
  return self.timeoutTo(duration, IO.fail(b), (a) => IO.succeedNow(a)).flatten;
}

/**
 * @@ fluent fncts.io.IO timeout
 */
export function timeout<R, E, A>(
  self: IO<R, E, A>,
  duration: Lazy<Duration>,
  __tsplusTrace?: string,
): IO<R, E, Maybe<A>> {
  return self.timeoutTo(duration, Nothing(), Maybe.just);
}
