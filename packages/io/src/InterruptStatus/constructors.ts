import { InterruptStatus } from "./definition.js";

/**
 * @@ static fncts.InterruptStatusOps interruptible
 */
export const interruptible = new InterruptStatus(true);

/**
 * @@ static fncts.InterruptStatusOps uninterruptible
 */
export const uninterruptible = new InterruptStatus(false);

/**
 * @@ static fncts.InterruptStatusOps fromBoolean
 */
export function fromBoolean(b: boolean): InterruptStatus {
  return b ? InterruptStatus.interruptible : InterruptStatus.uninterruptible;
}
