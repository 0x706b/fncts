/**
 * @@ fluent fncts.Conc mapIO
 */
export function mapIO<A, R, E, B>(self: Conc<A>, f: (a: A) => IO<R, E, B>, __tsplusTrace?: string): IO<R, E, Conc<B>> {
  return IO.foreach(self, f);
}
