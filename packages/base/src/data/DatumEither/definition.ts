/**
 * @@ type fncts.DatumEither
 */
export type DatumEither<E, A> = Datum<Either<E, A>>;

/**
 * @@ type fncts.DatumEitherOps
 */
export interface DatumEitherOps {}

export const DatumEither: DatumEitherOps = {};
