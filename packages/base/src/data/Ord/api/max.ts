/**
 * @@ static fncts.OrdOps max
 * @@ getter fncts.Ord max
 */
export function max<A>(O: Ord<A>): (x: A, y: A) => A {
  return (x, y) => (x === y || O.compare(x, y) > -1 ? x : y);
}
