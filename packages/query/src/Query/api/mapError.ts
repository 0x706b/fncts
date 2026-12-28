/**
 * @@ fluent fncts.query.Query mapError
 */
export function mapError<R, A, E, E1>(self: Query<R, E, A>, f: (e: E) => E1, __tsplusTrace?: string): Query<R, E1, A> {
  return self.bimap(f, Function.identity);
}
