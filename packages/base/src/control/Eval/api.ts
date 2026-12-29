import type { _A } from "@fncts/base/types";

import { EvalPrimitive, EvalTag } from "@fncts/base/control/Eval/definition";
import { identity } from "@fncts/base/data/function";

/**
 * @@ fluent fncts.control.Eval ap
 */
export function ap<B, A>(self: Eval<(a: A) => B>, fa: Eval<A>): Eval<B> {
  return self.zipWith(fa, (f, a) => f(a));
}

/**
 * @@ fluent fncts.control.Eval and
 */
export function and(self: Eval<boolean>, that: Eval<boolean>): Eval<boolean> {
  return self.zipWith(that, (b0, b1) => b0 && b1);
}

/**
 * @@ fluent fncts.control.Eval flatMap
 */
export function flatMap<A, B>(self: Eval<A>, f: (a: A) => Eval<B>): Eval<B> {
  const primitive = new EvalPrimitive(EvalTag.FlatMap) as any;
  primitive.i0    = self;
  primitive.i1    = f;
  return primitive;
}

/**
 * @@ static fncts.control.EvalOps whileLoop
 */
export function whileLoop<A>(check: Lazy<boolean>, body: Lazy<Eval<A>>, process: (a: A) => void): Eval<void> {
  return Eval.defer(() => {
    if (check()) {
      return body().flatMap((a) => {
        process(a);
        return whileLoop(check, body, process);
      });
    } else {
      return Eval.unit;
    }
  });
}

/**
 * @@ static fncts.control.EvalOps forEach
 */
export function forEach<A, B>(as: Iterable<A>, f: (a: A) => Eval<B>): Eval<Conc<B>> {
  return Eval.defer(() => {
    const iterator               = as[Symbol.iterator]();
    let value: IteratorResult<A> = iterator.next();

    const out = new ConcBuilder<B>();

    return Eval.whileLoop(
      () => !value?.done,
      () => f(value!.value),
      (b) => {
        out.append(b);
        value = iterator.next();
      },
    ).map(() => out.result());
  });
}

/**
 * @@ getter fncts.control.Eval flatten
 */
export function flatten<A>(self: Eval<Eval<A>>): Eval<A> {
  return self.flatMap(identity);
}

/**
 * @@ fluent fncts.control.Eval map
 */
export function map<A, B>(self: Eval<A>, f: (a: A) => B): Eval<B> {
  return self.flatMap((a) => Eval.now(f(a)));
}

/**
 * @@ fluent fncts.control.Eval zipWith
 */
export function zipWith<A, B, C>(self: Eval<A>, fb: Eval<B>, f: (a: A, b: B) => C): Eval<C> {
  return self.flatMap((a) => fb.map((b) => f(a, b)));
}

/**
 * @@ fluent fncts.control.Eval zip
 */
export function zip<A, B>(self: Eval<A>, fb: Eval<B>): Eval<Zipped.Make<A, B>> {
  return self.zipWith(fb, (a, b) => Zipped(a, b));
}

/**
 * @@ static fncts.control.EvalOps foreachWithIndex
 */
export function foreachWithIndex<A, B>(as: Iterable<A>, f: (index: number, a: A) => Eval<B>): Eval<ReadonlyArray<B>> {
  return Eval.defer(() => {
    const it = as[Symbol.iterator]();
    let i    = 0;
    let result: IteratorResult<A> = it.next();

    const out: Array<B> = [];

    return Eval.whileLoop(
      () => !result.done,
      () => f(i, result.value),
      (b) => {
        i++;
        result = it.next();
        out.push(b);
      },
    ).map(() => out);
  });
}

/**
 * @@ static fncts.control.EvalOps foreach
 */
export function foreach<A, B>(as: Iterable<A>, f: (a: A) => Eval<B>): Eval<ReadonlyArray<B>> {
  return Eval.defer(() => {
    const it = as[Symbol.iterator]();
    let result: IteratorResult<A> = it.next();
    const out: Array<B>           = [];
    return Eval.whileLoop(
      () => !result.done,
      () => f(result.value),
      (b) => {
        result = it.next();
        out.push(b);
      },
    ).map(() => out);
  });
}

/**
 * @@ static fncts.control.EvalOps all
 */
export function all<A extends ReadonlyArray<Eval<any>>>(...computations: A): Eval<{ [K in keyof A]: _A<A[K]> }>;
export function all<A extends Iterable<Eval<any>>>(
  computations: A,
): [A] extends [Iterable<infer A>] ? Eval<ReadonlyArray<_A<A>>> : never;
export function all<A extends Record<string, Eval<any>>>(computations: A): Eval<{ [K in keyof A]: _A<A[K]> }>;
export function all(
  ...args: [Record<string, Eval<any>>] | [Iterable<Eval<any>>] | ReadonlyArray<Eval<any>>
): Eval<any> {
  if (args.length === 1) {
    const arg = args[0];
    if (Symbol.iterator in arg) {
      return Eval.foreach(<Iterable<Eval<any>>>arg, identity);
    } else {
      return Eval.foreach(
        Object.entries(arg).map(([k, computation]) => (<Eval<any>>computation).map((value) => [k, value] as const)),
        identity,
      ).map((result) => {
        const out: Record<string, any> = {};
        for (const [k, v] of result) {
          out[k] = v;
        }
        return out;
      });
    }
  } else {
    return Eval.foreach(<Iterable<Eval<any>>>args, identity);
  }
}

class GenEval<A> {
  readonly _A!: () => A;
  *[Symbol.iterator](): Generator<GenEval<A>, A, any> {
    return yield this;
  }
  constructor(readonly computation: Eval<A>) {}
}

const __adapter = (_: Eval<any>) => new GenEval(_);

function runGenEval<T extends GenEval<A>, A>(
  state: IteratorYieldResult<T> | IteratorReturnResult<A>,
  iterator: Generator<T, A, any>,
): Eval<A> {
  if (state.done) {
    return Eval.now(state.value);
  }
  return state.value.computation.flatMap((a) => {
    const next = iterator.next(a);
    return runGenEval(next, iterator);
  });
}

/**
 * @@ static fncts.control.EvalOps gen
 */
export function gen<T extends GenEval<any>, A>(
  f: (i: { <A>(_: Eval<A>): GenEval<A> }) => Generator<T, A, any>,
): Eval<A> {
  return Eval.defer(() => {
    const iterator = f(__adapter);
    const state    = iterator.next();
    return runGenEval(state, iterator);
  });
}
