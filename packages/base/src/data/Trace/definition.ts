import type { TraceElement } from "../TraceElement.js";

/**
 * @@ type fncts.Trace
 * @@ companion fncts.TraceOps
 */
export class Trace {
  constructor(
    readonly fiberId: FiberId,
    readonly stackTrace: Conc<TraceElement>,
  ) {}
}
