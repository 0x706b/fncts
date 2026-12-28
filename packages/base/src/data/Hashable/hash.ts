import { isHashable } from "@fncts/base/data/Hashable/definition";
import { isArray, isDefined, isIterable } from "@fncts/base/util/predicates";

const CACHE          = new WeakMap<any, number>();
const IDENTITY_CACHE = new WeakMap<object, number>();
const CYCLE          = Symbol("Hashable.cycle");
const UNREAD         = Symbol("Hashable.unread");

type Active = Set<object>;

function complete(hash: () => number): number {
  try {
    return optimize(hash());
  } catch (error) {
    if (error === CYCLE) {
      return 0;
    }
    throw error;
  }
}

function visit(value: object, active: Active | undefined, hash: (active: Active) => number): number {
  const ancestors = active ?? new Set<object>();
  if (ancestors.has(value)) {
    throw CYCLE;
  }
  ancestors.add(value);
  try {
    return hash(ancestors);
  } finally {
    ancestors.delete(value);
  }
}
let _current = 0;

/**
 * @@ static fncts.HashableOps string
 */
export function hashString(str: string) {
  return optimize(_hashString(str));
}

function _hashString(str: string) {
  let h = 5381;
  let i = str.length;
  while (i) h = (h * 33) ^ str.charCodeAt(--i);
  return h;
}

/**
 * @@ static fncts.HashableOps number
 */
export function hashNumber(n: number): number {
  return optimize(_hashNumber(n));
}

function _hashNumber(n: number): number {
  if (!Number.isFinite(n)) return 0;
  let h = n | 0;
  if (h !== n) h ^= n * 0xffffffff;

  while (n > 0xffffffff) h ^= n /= 0xffffffff;
  return h;
}

/**
 * @@ static fncts.HashableOps object
 */
export function hashObject(value: object): number {
  return complete(() => _hashObject(value));
}

function _hashObject(value: object, active?: Active, valueOf: unknown = UNREAD): number {
  let h = CACHE.get(value);
  if (isDefined(h)) return h;
  if (isHashable(value)) {
    h = value[Symbol.hash];
  } else if (isArray(value)) {
    h = _hashArray(value, active);
  } else if (value instanceof Map) {
    h = _hashMap(value, active);
  } else if (value instanceof Set) {
    h = _hashSet(value, active);
  } else if (isIterable(value)) {
    h = _identityHash(value);
  } else {
    const ctor = (value as any).constructor;
    h = ctor === Object || ctor == null ? _hashPlainObject(value, active, valueOf, ctor) : _identityHash(value);
  }
  CACHE.set(value, h);
  return h;
}

/**
 * @@ static fncts.HashableOps plainObject
 */
export function hashPlainObject(o: any) {
  return complete(() => _hashPlainObject(o));
}

function _hashPlainObject(o: any, active?: Active, valueOf: unknown = UNREAD, ctor: unknown = UNREAD): number {
  return visit(o, active, (ancestors) => {
    const keys = Object.keys(o).sort();
    let h      = 12289;
    for (const key of keys) {
      let value: unknown;
      if (key === "valueOf" && valueOf !== UNREAD) {
        value = valueOf;
      } else if (key === "constructor" && ctor !== UNREAD) {
        value = ctor;
      } else {
        value = o[key];
      }
      h = _combineHash(h, _hashString(key));
      h = _combineHash(h, _hash(value, ancestors));
    }
    return h;
  });
}

function _hashMap(map: Map<unknown, unknown>, active?: Active): number {
  return visit(map, active, (ancestors) => {
    let h = 0;
    for (const [key, value] of map) {
      h = (h + _combineHash(_hash(key, ancestors), _hash(value, ancestors))) | 0;
    }
    return _combineHash(_combineHash(24593, map.size), h);
  });
}

function _hashSet(set: Set<unknown>, active?: Active): number {
  return visit(set, active, (ancestors) => {
    let h = 0;
    for (const value of set) {
      h = (h + _hash(value, ancestors)) | 0;
    }
    return _combineHash(_combineHash(49157, set.size), h);
  });
}

/**
 * @@ static fncts.HashableOps miscRef
 */
export function hashMiscRef(o: any) {
  return optimize(_hashMiscRef(o));
}

function _identityHash(o: object): number {
  let h = IDENTITY_CACHE.get(o);
  if (isDefined(h)) return h;
  h = _current++;
  IDENTITY_CACHE.set(o, h);
  return h;
}

function _hashMiscRef(o: any): number {
  return _identityHash(o);
}

/**
 * @@ static fncts.HashableOps array
 */
export function hashArray(arr: Array<any> | ReadonlyArray<any>): number {
  return complete(() => _hashArray(arr));
}

function _hashArray(arr: Array<any> | ReadonlyArray<any>, active?: Active): number {
  return visit(arr, active, (ancestors) => {
    let h = 6151;
    for (let i = 0; i < arr.length; i++) {
      h = _combineHash(h, _hash(arr[i], ancestors));
    }
    return h;
  });
}

/**
 * @@ static fncts.HashableOps iterator
 */
export function hashIterator(it: Iterator<any>): number {
  return optimize(_hashIterator(it));
}

function _hashIterator(it: Iterator<any>): number {
  let res: IteratorResult<any>;
  let h = 6151;
  while (!(res = it.next()).done) {
    h = _combineHash(h, hashUnknown(res.value));
  }
  return h;
}

/**
 * @@ static fncts.HashableOps unknown
 */
export function hashUnknown(value: unknown): number {
  return complete(() => _hash(value));
}

function isZero(value: unknown): boolean {
  return value === null || value === void 0 || value === false;
}

function _hash(arg: any, active?: Active): number {
  let x = arg;
  if (isZero(x)) return 0;
  const valueOf = x.valueOf;
  if (typeof valueOf === "function" && valueOf !== Object.prototype.valueOf) {
    x = valueOf.call(x);
    if (isZero(x)) return 0;
  }
  switch (typeof x) {
    case "number":
      return _hashNumber(x);
    case "string":
      return _hashString(x);
    case "function":
      return _hashMiscRef(x);
    case "object":
      return _hashObject(x, active, x === arg ? valueOf : UNREAD);
    case "boolean":
      return x === true ? 1 : 0;
    case "symbol":
      return _hashUniqueSymbol(x);
    case "bigint":
      return _hashString(x.toString(10));
    case "undefined": {
      return 0;
    }
  }
}

/**
 * @@ static fncts.HashableOps combine
 */
export function combineHash(x: number, y: number): number {
  return optimize(_combineHash(x, y));
}

function _combineHash(x: number, y: number): number {
  return (x * 53) ^ y;
}

/**
 * @@ static fncts.HashableOps symbol
 */
export function hashUniqueSymbol(sym: symbol): number {
  return optimize(_hashUniqueSymbol(sym));
}

function _hashUniqueSymbol(sym: symbol): number {
  const key = Symbol.keyFor(sym);
  if (key !== undefined) {
    return _hashString(key);
  }
  let h = CACHE.get(sym);
  if (isDefined(h)) {
    return h;
  }
  h = _current++;
  CACHE.set(sym, h);
  return h;
}

/**
 * @@ static fncts.HashableOps optimize
 */
export function optimize(n: number): number {
  return (n & 0xbfffffff) | ((n >>> 1) & 0x40000000);
}
