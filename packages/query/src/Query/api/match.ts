/**
 * @@ fluent fncts.query.Query match
 */
export function match<R, E, A, B, C>(
  self: Query<R, E, A>,
  failure: (e: E) => B,
  success: (a: A) => C,
): Query<R, never, B | C> {
  return self.matchQuery(
    (e) => Query.succeedNow(failure(e)),
    (a) => Query.succeedNow(success(a)),
  );
}
