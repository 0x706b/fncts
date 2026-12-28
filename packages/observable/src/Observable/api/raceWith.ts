import { raceInit } from "./race.js";

/**
 * @@ fluent fncts.observable.Observablen raceWith
 */
export function raceWith<R, E, A, O extends ReadonlyArray<ObservableInput<any, any>>>(
  fa: Observable<R, E, A>,
  ...sources: O
): Observable<
  R | Observable.EnvironmentOf<O[number]>,
  E | Observable.ErrorOf<O[number]>,
  A | Observable.TypeOf<O[number]>
> {
  // @ts-expect-error
  return !sources.length ? fa : new Observable(raceInit([fa, ...sources]));
}
