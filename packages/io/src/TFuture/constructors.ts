/**
 * @@ static fncts.io.TFutureOps make
 * @@ static fncts.io.TFutureOps __call
 */
export function make<E, A>(__tsplusTrace?: string): USTM<TFuture<E, A>> {
  return TRef.make<Maybe<Either<E, A>>>(Nothing()).map((_) => TFuture.get(_));
}

/**
 * @@ static fncts.io.TFutureOps makeCommit
 */
export function makeCommit<E, A>(__tsplusTrace?: string): UIO<TFuture<E, A>> {
  return TFuture.make<E, A>().commit;
}
