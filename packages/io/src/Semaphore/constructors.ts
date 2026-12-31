import { Fair } from "./Fair.js";

/**
 * Unsafely creates a new `Semaphore` with the specified number of permits.
 * Negative values are allowed and represent an initial permit deficit.
 *
 * @@ static fncts.io.SemaphoreOps unsafeMake
 */
export function unsafeMakeSemaphore(permits: number): Semaphore {
  return new Fair(permits);
}

/**
 * Creates a new `Semaphore` with the specified number of permits.
 * Negative values are allowed and represent an initial permit deficit.
 *
 * @@ static fncts.io.SemaphoreOps make
 * @@ static fncts.io.SemaphoreOps __call
 */
export function makeSemaphore(permits: number, __tsplusTrace?: string): UIO<Semaphore> {
  return IO(Semaphore.unsafeMake(permits));
}
