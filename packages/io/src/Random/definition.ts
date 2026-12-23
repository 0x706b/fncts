import type { ArrayInt } from "@fncts/base/util/rand";

/**
 * @@ static fncts.io.RandomOps Tag
 * @@ implicit
 */
export const RandomTag = Tag<Random>("fncts.io.Random");

/**
 * @@ type fncts.io.Random
 * @@ companion fncts.io.RandomOps
 */
export abstract class Random {
  abstract readonly nextDouble: UIO<number>;
  abstract readonly nextBoolean: UIO<boolean>;
  abstract readonly nextInt: UIO<number>;
  abstract nextRange(low: number, high: number, __tsplusTrace?: string): UIO<number>;
  abstract nextIntBetween(low: number, high: number, __tsplusTrace?: string): UIO<number>;
  abstract nextBigIntBetween(low: bigint, high: bigint, __tsplusTrace?: string): UIO<bigint>;
  abstract nextArrayIntBetween(low: ArrayInt, high: ArrayInt, __tsplusTrace?: string): UIO<ArrayInt>;
  abstract setSeed(seed: number, __tsplusTrace?: string): UIO<void>;
}
