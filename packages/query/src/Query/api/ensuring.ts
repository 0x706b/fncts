/**
 * @@ fluent fncts.query.Query ensuring
 */
export function ensuring<R, E, A, R1>(
  self: Query<R, E, A>,
  finalizer: Query<R1, never, any>,
  __tsplusTrace?: string,
): Query<R | R1, E, A> {
  return self.matchCauseQuery(
    (cause1) =>
      finalizer.matchCauseQuery(
        (cause2) => Query.failCauseNow(Cause.sequential(cause1, cause2)),
        () => Query.failCauseNow(cause1),
      ),
    (value) =>
      finalizer.matchCauseQuery(
        (cause) => Query.failCauseNow(cause),
        () => Query.succeedNow(value),
      ),
  );
}
