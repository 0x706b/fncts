import type { PDequeue } from "@fncts/io/Queue";

/**
 * @@ fluent fncts.io.Queue takeN
 */
export function takeN<RA, RB, EA, EB, A, B>(
  queue: PDequeue<RA, RB, EA, EB, A, B>,
  n: number,
  __tsplusTrace?: string,
): IO<RB, EB, Conc<B>> {
  return queue.takeBetween(n, n);
}
