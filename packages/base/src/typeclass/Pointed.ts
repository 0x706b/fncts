/**
 * @@ type fncts.Pointed
 * @@ derive nominal
 */
export interface Pointed<F extends Kind<Out<_>>> {
  readonly pure: <A>(a: A) => F<A>;
}

/**
 * @@ type fncts.PointedOps
 */
export interface PointedOps {}

export const Pointed: PointedOps = {};
