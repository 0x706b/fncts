/**
 * @@ fluent fncts.io.IO whenFiberRef
 * @@ static fncts.io.IOOps whenFiberRef
 */
export function whenFiberRef<R, E, A, S>(
  self: IO<R, E, A>,
  ref: FiberRef<S>,
  f: Predicate<S>,
  __tsplusTrace?: string,
): IO<R, E, Maybe<A>> {
  return self.whenIO(ref.get.map(f));
}
