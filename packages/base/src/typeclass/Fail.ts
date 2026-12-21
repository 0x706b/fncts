/**
 * @@ type fncts.Fail
 * @@ derive nominal
 */
export interface Fail<F extends Kind<Out<_>, Out<_>>> {
  readonly fail: <E, A = never>(e: E) => F<E, A>;
}

/**
 * @@ type fncts.FailOps
 */
export interface FailOps {}

export const Fail: FailOps = {};
