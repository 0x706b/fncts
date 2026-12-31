export const DurationTypeId = Symbol.for("fncts.Duration");
export type DurationTypeId = typeof DurationTypeId;

/**
 * @@ type fncts.Duration
 * @@ companion fncts.DurationOps
 */
export class Duration implements Equatable, Hashable {
  get [DurationTypeId](): DurationTypeId {
    return DurationTypeId;
  }
  constructor(readonly milliseconds: number) {}

  [Symbol.equals](that: unknown): boolean {
    return isDuration(that) && this.milliseconds === that.milliseconds;
  }

  get [Symbol.hash]() {
    return Hashable.number(this.milliseconds);
  }
}

export function isDuration(u: unknown): u is Duration {
  return hasInheritedTypeId(u, DurationTypeId);
}
