/**
 * @@ fluent fncts.ReadonlyArray splitWhere
 * @@ fluent fncts.Array splitWhere
 */
export function splitWhere<A>(self: ReadonlyArray<A>, p: Predicate<A>): readonly [ReadonlyArray<A>, ReadonlyArray<A>] {
  let cont = true;
  let i    = 0;
  while (cont && i < self.length) {
    if (p(self[i]!)) {
      cont = false;
    } else {
      i++;
    }
  }
  return self.splitAt(i);
}
