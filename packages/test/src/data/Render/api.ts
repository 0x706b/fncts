import type { RenderParam } from "../RenderParam.js";
import type { Render } from "./definition.js";

import { RenderFunction, RenderInfix } from "./definition.js";

/**
 * @@ static fncts.test.data.RenderOps fn
 */
export function fn(name: string, paramLists: Conc<Conc<RenderParam>>): Render {
  return new RenderFunction(name, paramLists);
}

/**
 * @@ static fncts.test.data.RenderOps infix
 */
export function infix(left: RenderParam, op: string, right: RenderParam): Render {
  return new RenderInfix(left, op, right);
}
