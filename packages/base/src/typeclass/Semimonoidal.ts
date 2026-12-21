/**
 * @@ type fncts.Semimonoidal
 * @@ derive nominal
 */
export interface Semimonoidal<F extends Kind<Out<_>>> {
  readonly zip: <A, B>(fa: F<A>, fb: F<B>) => F<Zipped.Make<A, B>>;
}

/**
 * @@ type fncts.SemimonoidalOps
 */
export interface SemimonoidalOps {}

export const Semimonoidal: SemimonoidalOps = {};

/**
 * @@ static fncts.SemimonoidalOps zip
 * @@ fluent global zip
 */
export function zip<F extends Kind<Out<_>>, A, B>(
  self: F<A>,
  that: F<B>,
  /** @@ auto */ F: Semimonoidal<F>,
): F<Zipped.Make<A, B>> {
  return F.zip(self, that);
}
