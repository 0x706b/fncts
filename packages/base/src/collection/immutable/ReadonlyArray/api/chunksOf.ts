/**
 * @@ fluent fncts.ReadonlyArray chunksOf
 * @@ fluent fncts.Array chunksOf
 */
export function chunksOf<A>(self: ReadonlyArray<A>, n: number): ReadonlyArray<ReadonlyArray<A>> {
  return self.chop((as) => as.splitAt(n));
}
