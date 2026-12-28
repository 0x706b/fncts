/**
 * @@ fluent fncts.query.Query orHaltWith
 */
export function orHaltWith<R, A, E>(
  self: Query<R, E, A>,
  f: (e: E) => unknown,
  __tsplusTrace?: string,
): Query<R, never, A> {
  return self.matchQuery((e) => Query.haltNow(f(e)), Query.succeedNow);
}

/**
 * @@ getter fncts.query.Query orHalt
 */
export function orHalt<R, E, A>(self: Query<R, E, A>, __tsplusTrace?: string): Query<R, never, A> {
  return self.orHaltWith(Function.identity);
}
