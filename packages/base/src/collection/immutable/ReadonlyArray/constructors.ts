/**
 * @@ static fncts.ArrayOps empty
 */
export function empty<A = never>(): ReadonlyArray<A> {
  return [];
}

/**
 * @@ static fncts.ArrayOps makeBy
 */
export function makeBy<A>(n: number, f: (i: number) => A): ReadonlyArray<A> {
  if (n < 0) {
    return [];
  }

  const j   = Math.max(0, Math.floor(n));
  const out = Array(n);
  for (let i = 0; i < j; i++) {
    out[i] = f(i);
  }
  return out;
}

/**
 * @@ static fncts.ArrayOps range
 */
export function range(start: number, end: number): ReadonlyArray<number> {
  return Array.makeBy(end - start + 1, (i) => start + i);
}

/**
 * @@ static fncts.ArrayOps replicate
 */
export function replicate<A>(n: number, a: A): ReadonlyArray<A> {
  return Array.makeBy(n, () => a);
}

/**
 * @@ static fncts.ArrayOps __call
 * @@ static fncts.ArrayOps make
 */
export function make<A>(...values: ReadonlyArray<A>): ReadonlyArray<A> {
  return values;
}

/**
 * @@ getter fncts.Array asReadonlyArray
 * @@ macro identity
 */
export function asReadonlyArray<A>(self: Array<A>): ReadonlyArray<A> {
  return self;
}
