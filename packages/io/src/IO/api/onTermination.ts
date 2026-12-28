/**
 * @@ fluent fncts.io.IO onTermination
 */
export function onTermination<R, E, A, R1>(
  self: IO<R, E, A>,
  cleanup: (cause: Cause<never>) => URIO<R1, any>,
  __tsplusTrace?: string,
): IO<R | R1, E, A> {
  return self.onExit((exit) =>
    exit.match(
      (cause) => {
        if (cause.isFailure) return IO.unit;
        else return cleanup(cause as Cause<never>);
      },
      () => IO.unit,
    ),
  );
}
