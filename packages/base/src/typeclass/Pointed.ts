/**
 * @@ type fncts.Pointed
 * @@ companion fncts.PointedOps
 * @@ derive nominal
 */
export interface Pointed<F extends Kind<Out<_>>> {
  readonly pure: <A>(a: A) => F<A>;
}
