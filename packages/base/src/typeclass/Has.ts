export declare const HasTypeId: unique symbol;
export type HasTypeId = typeof HasTypeId;

/**
 * @@ type fncts.Has
 */
export interface Has<T> {
  [HasTypeId]: {
    _T: () => T;
  };
}

/**
 * @@ operator fncts.Has &
 * @@ fluent fncts.Has merge
 */
export function merge<A extends Has<any>, B extends Has<any>>(self: A, that: B): A & B {
  return { ...self, ...that };
}
