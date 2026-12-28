/**
 * @@ static fncts.AsyncIterableOps __call
 */
export function asyncIterable<A>(iterator: Lazy<AsyncIterator<A>>): AsyncIterable<A> {
  return {
    [Symbol.asyncIterator]() {
      return iterator();
    },
  };
}

/**
 * @@ static fncts.AsyncIterableOps from
 */
export function from<A>(iterable: Iterable<A>): AsyncIterable<A> {
  return AsyncIterable((): AsyncIterator<A> => {
    let done = false;
    const ia = iterable[Symbol.iterator]();
    let value: IteratorResult<A>;
    return {
      next() {
        if (done) {
          return this.return!();
        }
        value = ia.next();
        if (value.done) {
          return this.return!();
        }
        return Promise.resolve(value);
      },
      async return(returnValue?: unknown) {
        if (!done) {
          done = true;
          if (typeof ia.return === "function") {
            await ia.return(returnValue);
          }
        }
        return { done: true, value: returnValue };
      },
    };
  });
}

/**
 * @@ static fncts.AsyncIterableOps fromValues
 */
export function fromValues<A extends ReadonlyArray<any>>(...values: A): AsyncIterable<A[number]> {
  return AsyncIterable.from(values);
}

/**
 * @@ fluent fncts.AsyncIterable filterMapWithIndex
 */
export function filterMapWithIndex<A, B>(
  self: AsyncIterable<A>,
  f: (index: number, a: A) => Maybe<B>,
): AsyncIterable<B> {
  return AsyncIterable<B>(() => {
    let done       = false;
    let i          = -1;
    const iterator = self[Symbol.asyncIterator]();
    let lastValue: B;

    function getNextValue(): Promise<IteratorResult<B>> {
      i++;
      return iterator.next().then((result) => {
        if (result.done) {
          return iteratorReturn();
        }

        const value = f(i, result.value);

        return value.match(
          () => getNextValue(),
          (b) => {
            lastValue = b;
            return { done: false, value: b };
          },
        );
      });
    }

    async function iteratorReturn(value?: unknown) {
      if (!done) {
        done = true;
        if (typeof iterator.return === "function") {
          await iterator.return(value);
        }
      }

      return { done: true, value: lastValue };
    }

    return {
      async next() {
        if (done) {
          return this.return!();
        }

        return getNextValue();
      },
      return: iteratorReturn,
    };
  });
}

/**
 * @@ fluent fncts.AsyncIterable filterWithIndex
 */
export function filterWithIndex<A, B extends A>(
  self: AsyncIterable<A>,
  refinement: RefinementWithIndex<number, A, B>,
): AsyncIterable<B>;
export function filterWithIndex<A>(self: AsyncIterable<A>, predicate: PredicateWithIndex<number, A>): AsyncIterable<A>;
export function filterWithIndex<A>(self: AsyncIterable<A>, predicate: PredicateWithIndex<number, A>): AsyncIterable<A> {
  return AsyncIterable<A>(() => {
    let done       = false;
    let i          = -1;
    const iterator = self[Symbol.asyncIterator]();
    let lastValue: A;

    function getNextValue(value: any): Promise<IteratorResult<A>> {
      i++;
      return iterator.next(value).then((result) => {
        if (result.done) {
          return iteratorReturn(value);
        }

        if (predicate(i, result.value)) {
          lastValue = result.value;
          return { done: false, value: result.value };
        } else {
          return getNextValue(value);
        }
      });
    }

    async function iteratorReturn(value: any) {
      if (!done) {
        done = true;
        if (typeof iterator.return === "function") {
          await iterator.return(value);
        }
      }

      return { done: true, value: lastValue };
    }

    return {
      async next(value) {
        if (done) {
          return this.return!(value);
        }

        return getNextValue(value);
      },
      return: iteratorReturn,
    };
  });
}

/**
 * @@ fluent fncts.AsyncIterable filter
 */
export function filter<A, B extends A>(self: AsyncIterable<A>, refinement: Refinement<A, B>): AsyncIterable<B>;
export function filter<A>(self: AsyncIterable<A>, predicate: Predicate<A>): AsyncIterable<A>;
export function filter<A>(self: AsyncIterable<A>, predicate: Predicate<A>): AsyncIterable<A> {
  return self.filterWithIndex((_, a) => predicate(a));
}

/**
 * @@ fluent fncts.AsyncIterable mapWithIndex
 */
export function mapWithIndex<A, B>(self: AsyncIterable<A>, f: (i: number, a: A) => B): AsyncIterable<B> {
  return AsyncIterable<B>(() => {
    let done = false;
    let n    = 0;
    const ia = self[Symbol.asyncIterator]();
    return {
      async next() {
        if (done) {
          return this.return!();
        }
        return ia.next().then((result) => {
          if (result.done) {
            return this.return!();
          }
          return { done: false, value: f(n++, result.value) };
        });
      },
      async return(value?: unknown) {
        if (!done) {
          done = true;
          if (typeof ia.return === "function") {
            await ia.return(value);
          }
        }
        return { done: true, value };
      },
    };
  });
}

/**
 * @@ fluent fncts.AsyncIterable map
 */
export function map<A, B>(self: AsyncIterable<A>, f: (a: A) => B): AsyncIterable<B> {
  return self.mapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.AsyncIterable mapPromiseWithIndex
 */
export function mapPromiseWithIndex<A, B>(
  self: AsyncIterable<A>,
  f: (i: number, a: A) => Promise<B>,
): AsyncIterable<B> {
  return AsyncIterable<B>(() => {
    let done = false;
    let n    = 0;
    const ia = self[Symbol.asyncIterator]();
    return {
      async next() {
        if (done) {
          return this.return!();
        }
        return ia.next().then((result) => {
          if (result.done) {
            return this.return!();
          }
          return f(n++, result.value).then((value) => ({ done: false, value }));
        });
      },
      async return(value?: unknown) {
        if (!done) {
          done = true;
          if (typeof ia.return === "function") {
            await ia.return(value);
          }
        }
        return { done: true, value };
      },
    };
  });
}

/**
 * @@ fluent fncts.AsyncIterable mapPromise
 */
export function mapPromise<A, B>(self: AsyncIterable<A>, f: (a: A) => Promise<B>): AsyncIterable<B> {
  return self.mapPromiseWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.AsyncIterable zipWith
 */
export function zipWith<A, B, C>(
  self: AsyncIterable<A>,
  that: AsyncIterable<B>,
  f: (a: A, b: B) => C,
): AsyncIterable<C> {
  return AsyncIterable<C>(() => {
    let done = false;
    const ia = self[Symbol.asyncIterator]();
    const ib = that[Symbol.asyncIterator]();
    return {
      async next() {
        if (done) {
          return this.return!();
        }

        return Promise.all([ia.next(), ib.next()]).then(([va, vb]) => {
          return va.done || vb.done ? this.return!() : { done: false, value: f(va.value, vb.value) };
        });
      },
      async return(value?: unknown) {
        if (!done) {
          done = true;
          await Promise.all([
            typeof ia.return === "function" ? ia.return(value) : undefined,
            typeof ib.return === "function" ? ib.return(value) : undefined,
          ]);
        }
        return { done: true, value };
      },
    };
  });
}

/**
 * @@ fluent fncts.AsyncIterable zipWithPromise
 */
export function zipWithPromise<A, B, C>(
  self: AsyncIterable<A>,
  that: AsyncIterable<B>,
  f: (a: A, b: B) => Promise<C>,
): AsyncIterable<C> {
  return AsyncIterable<C>(() => {
    let done = false;
    const ia = self[Symbol.asyncIterator]();
    const ib = that[Symbol.asyncIterator]();
    return {
      async next() {
        if (done) {
          return this.return!();
        }

        const [va, vb] = await Promise.all([ia.next(), ib.next()]);
        return va.done || vb.done ? this.return!() : { done: false, value: await f(va.value, vb.value) };
      },
      async return(value?: unknown) {
        if (!done) {
          done = true;
          await Promise.all([
            typeof ia.return === "function" ? ia.return(value) : undefined,
            typeof ib.return === "function" ? ib.return(value) : undefined,
          ]);
        }
        return { done: true, value };
      },
    };
  });
}

/**
 * @@ fluent fncts.AsyncIterable foldLeftWithIndex
 */
export function foldLeftWithIndex<A, B>(
  self: AsyncIterable<A>,
  b: B,
  f: (i: number, b: B, a: A) => B | PromiseLike<B>,
): Promise<B> {
  let res        = b;
  let i          = -1;
  const iterator = self[Symbol.asyncIterator]();

  function pull(): Promise<B> {
    return iterator.next().then((result) => {
      i++;
      if (result.done) {
        return res;
      } else {
        const r = f(i, res, result.value);

        if (isObject(r) && typeof r.then === "function") {
          return r.then((b) => {
            res = b;
            return pull();
          });
        } else {
          res = r as B;
          return pull();
        }
      }
    });
  }

  return pull();
}
