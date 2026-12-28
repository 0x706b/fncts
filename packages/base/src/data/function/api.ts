/**
 * @@ fluent fncts.Function compose
 */
export function compose<A extends ReadonlyArray<any>, B, C>(
  f: (...params: A) => B,
  g: (b: B) => C,
): (...params: A) => C {
  return (...params) => g(f(...params));
}

/**
 * @@ static fncts.FunctionOps constVoid
 */
export function constVoid(): void {
  return undefined;
}

/**
 * @@ static fncts.FunctionOps identity
 * @@ macro identity
 */
export function identity<A>(a: A): A {
  return a;
}

/**
 * @@ static fncts.FunctionOps tuple
 */
export function tuple<A extends ReadonlyArray<unknown>>(...as: A): A {
  return as;
}

/**
 * @@ getter fncts.Function tupled
 */
export function tupled<A, B, C>(f: (a: A, b: B) => C): (_: readonly [A, B]) => C {
  return ([a, b]) => f(a, b);
}

/**
 * @@ fluent global unsafeCoerce
 * @@ static fncts.FunctionOps unsafeCoerce
 * @@ macro identity
 */
export function unsafeCoerce<B, A = unknown>(a: A): B {
  return a as unknown as B;
}
