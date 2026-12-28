/**
 * @@ fluent fncts.query.Query bimap
 */
export function bimap<R, E, A, E1, B>(
  self: Query<R, E, A>,
  failure: (e: E) => E1,
  success: (a: A) => B,
  __tsplusTrace?: string,
): Query<R, E1, B> {
  return self.matchQuery(
    (e) => Query.failNow(failure(e)),
    (a) => Query.succeedNow(success(a)),
  );
}
