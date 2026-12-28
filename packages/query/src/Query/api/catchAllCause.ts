/**
 * @@ fluent fncts.query.Query catchAllCause
 */
export function catchAllCause<R, A, E, R1, E1, B>(
  self: Query<R, E, A>,
  f: (cause: Cause<E>) => Query<R1, E1, B>,
  __tsplusTrace?: string,
): Query<R | R1, E1, A | B> {
  return self.matchCauseQuery(f, Query.succeedNow);
}

/**
 * @@ fluent fncts.query.Query catchAll
 */
export function catchAll<R, A, E, R1, E1, B>(
  self: Query<R, E, A>,
  f: (e: E) => Query<R1, E1, B>,
  __tsplusTrace?: string,
): Query<R | R1, E1, A | B> {
  return self.matchQuery(f, Query.succeedNow);
}
