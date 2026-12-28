/**
 * @@ fluent fncts.query.Query map
 */
export function map<R, E, A, B>(self: Query<R, E, A>, f: (a: A) => B): Query<R, E, B> {
  return new Query(self.step.map((result) => result.map(f)));
}
