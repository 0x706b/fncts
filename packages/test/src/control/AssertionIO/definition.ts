import type { AssertionValue } from "../../data/AssertionValue.js";
import type { Render } from "../../data/Render.js";
import type { FreeBooleanAlgebraIO } from "../FreeBooleanAlgebraIO.js";

import { AssertionAnnotationMap } from "../../data/AssertionAnnotationMap.js";

export type AssertResultIO<A> = FreeBooleanAlgebraIO<never, never, AssertionValue<A>>;

export const AssertionIOTypeId = Symbol.for("fncts.test.AssertionIO");
export type AssertionIOTypeId = typeof AssertionIOTypeId;

/**
 * @@ type fncts.test.AssertionIO
 * @@ companion fncts.test.AssertionIOOps
 */
export class AssertionIO<A> {
  get [AssertionIOTypeId](): AssertionIOTypeId {
    return AssertionIOTypeId;
  }
  constructor(
    readonly render: Render,
    readonly runIO: (actual: A) => AssertResultIO<A>,
    readonly annotations: AssertionAnnotationMap = AssertionAnnotationMap.empty,
  ) {}
  get rendered() {
    return this.render.rendered;
  }
}

export function isAssertionIO(u: unknown): u is AssertionIO<unknown> {
  return hasInheritedTypeId(u, AssertionIOTypeId);
}
