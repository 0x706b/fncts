import type { Check } from "../src/Check.js";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type IsRecord<A> = Check<Check.IsRecord<A>>;
type IsDictionary<A> = Check<Check.IsDictionary<A>>;

type FiniteRecord = Record<"a" | "b", number>;
type Dictionary = Record<string, number>;
declare const symbolKey: unique symbol;

type Cases = [
  Assert<Equal<IsDictionary<FiniteRecord>, Check.False>>,
  Assert<Equal<IsRecord<Dictionary>, Check.False>>,
  Assert<Equal<IsDictionary<Dictionary>, Check.True>>,
  Assert<Equal<IsRecord<Record<number, number>>, Check.False>>,
  Assert<Equal<IsRecord<Record<symbol, number>>, Check.False>>,
  Assert<Equal<IsRecord<{ [symbolKey]: number }>, Check.False>>,
  Assert<Equal<IsRecord<{ a: number; b: string }>, Check.False>>,
  Assert<Equal<IsRecord<{ a: number } | { b: number }>, Check.False>>,
];

/**
 * @tsplus type test.CheckGuard
 * @tsplus derive nominal
 */
export interface TestGuard<A> {
  readonly is: (value: unknown) => value is A;
}

/** @tsplus derive test.CheckGuard<_> 15 */
export declare function recordRule<A extends Record<string, any>>(
  ...args: Check<Check.IsRecord<A>> extends Check.True
    ? [key: TestGuard<keyof A>, value: TestGuard<A[keyof A]>, requiredKeys: { [K in keyof A]: 0 }]
    : never
): TestGuard<A>;

/** @tsplus derive test.CheckGuard<_> 15 */
export declare function dictionaryRule<A extends Record<string, any>>(
  ...args: Check<Check.IsDictionary<A>> extends Check.True ? [value: TestGuard<A[keyof A]>] : never
): TestGuard<A>;

export function dictionary<A>(codomain: TestGuard<A>): TestGuard<Record<string, A>> {
  return Derive();
}
