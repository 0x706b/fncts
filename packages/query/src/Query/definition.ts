import type { Result } from "@fncts/query/internal/Result";

export const QueryTypeId = Symbol.for("fncts.query.Query");
export type QueryTypeId = typeof QueryTypeId;

/**
 * @@ type fncts.query.Query
 * @@ companion fncts.query.QueryOps
 */
export class Query<R, E, A> {
  readonly [QueryTypeId]: QueryTypeId = QueryTypeId;
  constructor(readonly step: IO<R, never, Result<R, E, A>>) {}
}
