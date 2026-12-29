/**
 * @@ static fncts.OrdOps min
 * @@ getter fncts.Ord min
 */
export function min<A>(O: Ord<A>): (x: A, y: A) => A {
  return (x, y) => (x === y || O.compare(x, y) < 1 ? x : y);
}
