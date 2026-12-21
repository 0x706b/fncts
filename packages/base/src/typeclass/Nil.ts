/**
 * @@ type fncts.Nil
 * @@ derive nominal
 */
export interface Nil<F extends Kind<Out<_>>> {
  readonly nil: <A = never>() => F<A>;
}
