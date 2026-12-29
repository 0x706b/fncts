/**
 * @@ type fncts.Fail
 * @@ companion fncts.FailOps
 * @@ derive nominal
 */
export interface Fail<F extends Kind<Out<_>, Out<_>>> {
  readonly fail: <E, A = never>(e: E) => F<E, A>;
}
