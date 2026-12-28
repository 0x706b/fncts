/**
 * @@ fluent fncts.Conc filterIO
 */
export function filterIO<A, R, E>(
  self: Conc<A>,
  p: (a: A) => IO<R, E, boolean>,
  __tsplusTrace?: string,
): IO<R, E, Conc<A>> {
  return IO.filter(self, p);
}
