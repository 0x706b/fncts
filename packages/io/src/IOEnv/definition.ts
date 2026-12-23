import { Console } from "@fncts/io/Console";

export type IOEnv = Clock | Console | Random;

/**
 * @@ type fncts.io.IOEnvOps
 */
export interface IOEnvOps {}

export const IOEnv: IOEnvOps = {};

/**
 * @@ static fncts.io.IOEnvOps environment
 */
export const environment = Environment().add(Clock.Live).add(Random.Live).add(Console.Live);
