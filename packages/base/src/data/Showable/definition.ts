import type { ShowComputation } from "@fncts/base/data/Showable/context";

/**
 * Symbol key used to define custom `Showable` formatting methods on objects.
 */
export const showableSymbol = Symbol.for("fncts.Showable");

/**
 * Alias of `showableSymbol` exposed on `Symbol` as `Symbol.showable`.
 *
 * @@ static fncts.builtin.SymbolOps showable
 */
export const _showable: typeof showableSymbol = showableSymbol;

/**
 * Protocol implemented by types providing custom `ShowDoc` formatting via `[Symbol.showable]()`.
 *
 * @@ type fncts.Showable
 * @@ companion fncts.ShowableOps
 */
export interface Showable {
  [showableSymbol](): ShowComputation;
}

/**
 * Walks the prototype chain of `value` using property descriptors and returns the
 * `[showableSymbol]` method if present as a function-valued data property, without invoking getters.
 */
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

/**
 * Type guard checking whether `value` is an object implementing a data-property `[showableSymbol]` method.
 */
export function isShowable(value: unknown): value is Showable {
  return isObject(value) && getShowableMethod(value) !== undefined;
}
