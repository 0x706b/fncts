import type { RenderParam } from "../RenderParam.js";

import { isObject } from "@fncts/base/util/predicates";

export const RenderTypeId = Symbol.for("fncts.test.data.Render");
export type RenderTypeId = typeof RenderTypeId;

export const enum RenderTag {
  Function = "Function",
  Infix = "Infix",
}

export class RenderFunction {
  readonly [RenderTypeId]: RenderTypeId = RenderTypeId;
  readonly _tag = RenderTag.Function;
  constructor(
    readonly name: string,
    readonly paramLists: Conc<Conc<RenderParam>>,
  ) {}
  get rendered(): string {
    return `${this.name}(${this.paramLists.map((ps) => ps.map((p) => p.rendered).join(", ")).join("")})`;
  }
}

export class RenderInfix {
  readonly [RenderTypeId]: RenderTypeId = RenderTypeId;
  readonly _tag = RenderTag.Infix;
  constructor(
    readonly left: RenderParam,
    readonly op: string,
    readonly right: RenderParam,
  ) {}
  get rendered(): string {
    return `(${this.left.rendered} ${this.op} ${this.right.rendered})`;
  }
}

/**
 * @@ type fncts.test.data.Render
 */
export type Render = RenderFunction | RenderInfix;

export function isRender(u: unknown): u is Render {
  return isObject(u) && RenderTypeId in u;
}

/**
 * @@ type fncts.test.data.RenderOps
 */
export interface RenderOps {}

export const Render: RenderOps = {};
