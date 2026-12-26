import type { AssertionIO } from "../../control/AssertionIO/definition.js";

import { isObject } from "@fncts/base/util/predicates";

export const RenderParamTypeId = Symbol.for("fncts.test.data.RenderParam");
export type RenderParamTypeId = typeof RenderParamTypeId;

export const enum RenderParamTag {
  AssertionIO = "AssertionIO",
  Value = "Value",
}

export class RenderAssertionIO<A> {
  readonly [RenderParamTypeId]: RenderParamTypeId = RenderParamTypeId;
  readonly _tag = RenderParamTag.AssertionIO;
  constructor(readonly assertion: AssertionIO<A>) {}
}

export class RenderValue<A> {
  readonly [RenderParamTypeId]: RenderParamTypeId = RenderParamTypeId;
  readonly _tag = RenderParamTag.Value;
  constructor(readonly value: A) {}
}

/**
 * @@ type fncts.test.data.RenderParam
 */
export type RenderParam<A = any> = RenderAssertionIO<A> | RenderValue<A>;

export function isRenderParam(u: unknown): u is RenderParam {
  return isObject(u) && RenderParamTypeId in u;
}

/**
 * @@ type fncts.test.data.RenderParamOps
 */
export interface RenderParamOps {}

export const RenderParam: RenderParamOps = {};
