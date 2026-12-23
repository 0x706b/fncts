/**
 * @@ type fncts.io.Semaphore.Reservation
 * @@ companion fncts.io.Semaphore.ReservationOps
 */
export class Reservation {
  constructor(
    readonly acquire: UIO<void>,
    readonly release: UIO<void>,
  ) {}
}

/**
 * @@ static fncts.io.Semaphore.ReservationOps zero
 */
export const zero = new Reservation(IO.unit, IO.unit);
