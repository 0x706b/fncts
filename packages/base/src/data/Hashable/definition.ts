/**
 * @@ static fncts.builtin.SymbolOps hash
 */
export const hashSymbol: unique symbol = Symbol.for("fncts.Hashable");

/**
 * @@ type fncts.Hashable
 * @@ companion fncts.HashableOps
 */
export interface Hashable {
  [hashSymbol]: number;
}

/**
 * @@ static fncts.HashableOps is
 */
export function isHashable(u: unknown): u is Hashable {
  return isObject(u) && Symbol.hash in u;
}
