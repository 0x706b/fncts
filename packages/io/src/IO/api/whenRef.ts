/**
 * @@ fluent fncts.io.IO whenRef
 * @@ static fncts.io.IOOps whenRef
 */
export function whenRef<R, E, A, S>(self: IO<R, E, A>, ref: Ref<S>, f: Predicate<S>): IO<R, E, Maybe<A>> {
  return self.whenIO(ref.get.map(f));
}
