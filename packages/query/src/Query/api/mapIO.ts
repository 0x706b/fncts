/**
 * @@ fluent fncts.query.Query mapIO
 */
export function mapIO<R, E, A, R1, E1, B>(self: Query<R, E, A>, f: (a: A) => IO<R1, E1, B>): Query<R | R1, E | E1, B> {
  return self.flatMap((a) => Query.fromIO(f(a)));
}
