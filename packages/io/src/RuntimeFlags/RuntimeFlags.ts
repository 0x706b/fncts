import type { RuntimeFlagsPatch } from "./Patch.js";

import { RuntimeFlag } from "../RuntimeFlag.js";

/**
 * @@ type fncts.io.RuntimeFlags
 */
export type RuntimeFlags = number & {
  readonly RuntimeFlags: unique symbol;
};

/**
 * @@ type fncts.io.RuntimeFlagsOps
 */
export interface RuntimeFlagsOps {}

export const RuntimeFlags: RuntimeFlagsOps = {};

export declare namespace RuntimeFlags {
  type Patch = RuntimeFlagsPatch;
}

/**
 * @@ static fncts.io.RuntimeFlagsOps __call
 */
export function makeRuntimeFlags(...flags: ReadonlyArray<RuntimeFlag>): RuntimeFlags {
  return flags.reduce((b, a) => b | a, 0) as RuntimeFlags;
}

/**
 * @@ fluent fncts.io.RuntimeFlags isEnabled
 */
export function isEnabled(flags: RuntimeFlags, flag: RuntimeFlag): boolean {
  return (flags & flag) !== 0;
}

/**
 * @@ fluent fncts.io.RuntimeFlags enable
 */
export function enable(flags: RuntimeFlags, flag: RuntimeFlag): RuntimeFlags {
  return (flags | flag) as RuntimeFlags;
}

/**
 * @@ getter fncts.io.RuntimeFlags cooperativeYielding
 */
export function cooperativeYielding(flags: RuntimeFlags): boolean {
  return flags.isEnabled(RuntimeFlag.CooperativeYielding);
}

/**
 * @@ getter fncts.io.RuntimeFlags currentFiber
 */
export function currentFiber(flags: RuntimeFlags): boolean {
  return flags.isEnabled(RuntimeFlag.CurrentFiber);
}

/**
 * @@ getter fncts.io.RuntimeFlags fiberRoots
 */
export function fiberRoots(flags: RuntimeFlags): boolean {
  return flags.isEnabled(RuntimeFlag.FiberRoots);
}

/**
 * @@ getter fncts.io.RuntimeFlags interruption
 */
export function interruption(flags: RuntimeFlags): boolean {
  return flags.isEnabled(RuntimeFlag.Interruption);
}

/**
 * @@ getter fncts.io.RuntimeFlags windDown
 */
export function windDown(flags: RuntimeFlags): boolean {
  return flags.isEnabled(RuntimeFlag.WindDown);
}

/**
 * @@ getter fncts.io.RuntimeFlags opSupervision
 */
export function opSpervision(flags: RuntimeFlags): boolean {
  return flags.isEnabled(RuntimeFlag.OpSupervision);
}

/**
 * @@ getter fncts.io.RuntimeFlags interruptible
 */
export function interruptible(flags: RuntimeFlags): boolean {
  return interruption(flags) && !windDown(flags);
}

/**
 * @@ fluent fncts.io.RuntimeFlags diff
 */
export function diff(oldValue: RuntimeFlags, newValue: RuntimeFlags) {
  return RuntimeFlags.Patch(oldValue ^ newValue, newValue);
}

/**
 * @@ static fncts.io.RuntimeFlagsOps none
 */
export const none = 0 as RuntimeFlags;

/**
 * @@ static fncts.io.RuntimeFlagsOps default
 */
export const defaultRuntimeFlags = RuntimeFlags(
  RuntimeFlag.FiberRoots,
  RuntimeFlag.Interruption,
  RuntimeFlag.CooperativeYielding,
);
