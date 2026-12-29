/**
 * Walks the prototype chain of `value` and returns the first property descriptor found for `key`.
 */
export function getOwnOrInheritedDescriptor(value: object, key: PropertyKey): PropertyDescriptor | undefined {
  let owner: object | null = value;
  while (owner !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key);
    if (descriptor !== undefined) {
      return descriptor;
    }
    owner = Object.getPrototypeOf(owner);
  }
  return undefined;
}

/**
 * Walks the prototype chain of `value` using property descriptors and returns the method at `key`
 * if the first descriptor found is a function-valued data property, without invoking getters.
 */
export function getOwnOrInheritedMethod<F extends (...args: ReadonlyArray<any>) => any>(
  value: object,
  key: PropertyKey,
): F | undefined {
  const descriptor = getOwnOrInheritedDescriptor(value, key);
  return descriptor !== undefined && typeof descriptor.value === "function" ? (descriptor.value as F) : undefined;
}
