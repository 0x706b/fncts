import type { ShowComputation } from "@fncts/base/data/Showable/context";

export const showableSymbol = Symbol("fncts.Showable");

/**
 * @@ static fncts.builtin.SymbolOps showable
 */
export const _showable: typeof showableSymbol = showableSymbol;

export interface Showable {
  [showableSymbol](): ShowComputation;
}

export function getShowableMethod(value: object): (() => ShowComputation) | undefined {
  let current: object | null = value;
  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, showableSymbol);
    if (descriptor !== undefined) {
      return typeof descriptor.value === "function" ? (descriptor.value as () => ShowComputation) : undefined;
    }
    current = Object.getPrototypeOf(current);
  }
  return undefined;
}

export function isShowable(value: unknown): value is Showable {
  return isObject(value) && getShowableMethod(value) !== undefined;
}

/**
 * @@ type ShowableOps
 */
export interface ShowableOps {}

export const Showable: ShowableOps = {};
