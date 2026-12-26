import { isObject } from "@fncts/base/util/predicates";

export const GenFailureDetailsTypeId = Symbol.for("fncts.test.data.GenFailureDetails");
export type GenFailureDetailsTypeId = typeof GenFailureDetailsTypeId;

export class GenFailureDetails<A = any> {
  readonly [GenFailureDetailsTypeId]: GenFailureDetailsTypeId = GenFailureDetailsTypeId;
  constructor(
    readonly initialInput: A,
    readonly shrunkenInput: A,
    readonly iterations: number,
  ) {}
}

export function isGenFailureDetails(u: unknown): u is GenFailureDetails {
  return isObject(u) && GenFailureDetailsTypeId in u;
}
