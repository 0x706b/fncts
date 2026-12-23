/**
 * @@ type fncts.io.Clock
 * @@ companion fncts.io.ClockOps
 */
export abstract class Clock {
  abstract readonly currentTime: UIO<number>;
  abstract sleep(duration: Lazy<Duration>, __tsplusTrace?: string): UIO<void>;
}

/**
 * @@ static fncts.io.ClockOps Tag
 * @@ implicit
 */
export const ClockTag = Tag<Clock>("fncts.io.Clock");
