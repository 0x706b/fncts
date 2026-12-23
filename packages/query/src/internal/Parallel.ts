import type { DataSource } from "@fncts/query/DataSource";
import type { BlockedRequest } from "@fncts/query/internal/BlockedRequest";

import { Sequential } from "@fncts/query/internal/Sequential";

export const ParallelTypeId = Symbol.for("fncts.query.Parallel");
export type ParallelTypeId = typeof ParallelTypeId;

export const ParallelVariance = Symbol.for("fncts.query.Parallel.Variance");
export type ParallelVariance = typeof ParallelVariance;

/**
 * @@ type fncts.query.Parallel
 * @@ companion fncts.query.ParallelOps
 */
export class Parallel<R> {
  readonly [ParallelTypeId]: ParallelTypeId = ParallelTypeId;
  declare [ParallelVariance]: {
    readonly _R: (_: never) => R;
  };

  constructor(readonly map: HashMap<DataSource<any, any>, Conc<BlockedRequest<any>>>) {}
}

/**
 * @@ pipeable fncts.query.Parallel concat
 */
export function concat<R1>(that: Parallel<R1>) {
  return <R>(self: Parallel<R>): Parallel<R | R1> => {
    return new Parallel(
      that.map.foldLeftWithIndex(self.map, (k, map, v) =>
        map.set(
          k,
          map.get(k).match(
            () => v,
            (requests) => requests.concat(v),
          ),
        ),
      ),
    );
  };
}

/**
 * @@ getter fncts.query.Parallel isEmpty
 */
export function isEmpty<R>(self: Parallel<R>): boolean {
  return self.map.isEmpty;
}

/**
 * @@ getter fncts.query.Parallel keys
 */
export function keys<R>(self: Parallel<R>): Iterable<DataSource<R, any>> {
  return self.map.keys;
}

/**
 * @@ getter fncts.query.Parallel toIterable
 */
export function toIterable<R>(self: Parallel<R>): Iterable<readonly [DataSource<R, any>, Conc<BlockedRequest<any>>]> {
  return self.map;
}

/**
 * @@ getter fncts.query.Parallel sequential
 */
export function sequential<R>(self: Parallel<R>): Sequential<R> {
  return new Sequential(self.map.map((v) => Conc(v)));
}

/**
 * @@ static fncts.query.ParallelOps __call
 */
export function makeParallel<R, A>(dataSource: DataSource<R, A>, blockedRequest: BlockedRequest<A>): Parallel<R> {
  return new Parallel(HashMap([dataSource, Conc(blockedRequest)]));
}

/**
 * @@ static fncts.query.ParallelOps empty
 */
export const empty: Parallel<never> = new Parallel(HashMap.empty());
