/**
 * @@ fluent fncts.query.Query mapDataSources
 */
export function mapDataSources<R, E, A, R1>(self: Query<R, E, A>, f: DataSourceAspect<R1>): Query<R | R1, E, A> {
  return new Query(self.step.map((result) => result.mapDataSources(f)));
}
