import type { DiffComputation } from "./env.js";

export const diffSymbol: unique symbol = Symbol.for("fncts.Diffable");

/**
 * @@ static fncts.builtin.SymbolOps diff
 */
export const _diff: typeof diffSymbol = diffSymbol;

/**
 * @@ type fncts.Diffable
 * @@ companion fncts.DiffableOps
 */
export interface Diffable {
  [diffSymbol](actual: unknown): DiffComputation;
}

/**
 * @@ type fncts.DiffableOps
 */
export interface DiffableOps {}

export const Diffable: DiffableOps = {};

/**
 * @@ type fncts.Diff
 * @@ companion fncts.DiffOps
 */
export interface Diff<A> {
  readonly diff: (expected: A, actual: A) => DiffComputation;
}

/**
 * @@ type fncts.DiffOps
 */
export interface DiffOps {}

export const Diff: DiffOps = {};

/**
 * @@ static fncts.DiffOps __call
 */
export function makeDiff<A>(D: Diff<A>): Diff<A> {
  return D;
}

export function getDiffableMethod(value: object): ((actual: unknown) => DiffComputation) | undefined {
  let current: object | null = value;
  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, diffSymbol);
    if (descriptor !== undefined) {
      return typeof descriptor.value === "function" ? descriptor.value : undefined;
    }
    current = Object.getPrototypeOf(current);
  }
  return undefined;
}

/**
 * @@ static fncts.DiffableOps isDiffable
 */
export function isDiffable(value: unknown): value is Diffable {
  return typeof value === "object" && value !== null && getDiffableMethod(value) !== undefined;
}
