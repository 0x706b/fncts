/**
 * @@ fluent fncts.query.Query mapErrorCause
 */
export function mapErrorCause<R, A, E, E1>(
  self: Query<R, E, A>,
  f: (cause: Cause<E>) => Cause<E1>,
  __tsplusTrace?: string,
): Query<R, E1, A> {
  return self.matchCauseQuery((c) => Query.failCauseNow(f(c)), Query.succeedNow);
}
