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
 * @@ pipeable-operator fncts.Has &
 * @@ pipeable fncts.Has merge
 */
export function merge<B extends Has<any>>(that: B) {
  return <A extends Has<any>>(self: A): A & B => {
    return { ...self, ...that };
  };
}
