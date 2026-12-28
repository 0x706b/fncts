/**
 * @@ fluent fncts.ReadonlyArray splitAt
 * @@ fluent fncts.Array splitAt
 */
export function splitAt<A>(as: ReadonlyArray<A>, n: number): readonly [ReadonlyArray<A>, ReadonlyArray<A>] {
  return [as.slice(0, n), as.slice(n)];
}
