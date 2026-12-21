/**
 * @@ type fncts.EitherT
 */
export type EitherT<F extends Kind<Out<_>>, E, A> = F<Either<E, A>>;

/**
 * @@ type fncts.EitherTOps
 */
export interface EitherTOps {}

export const EitherT: EitherTOps = {};
