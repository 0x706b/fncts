/*
 * This file contains software ported from:
 *
 * Scala (https://www.scala-lang.org)
 *
 * Copyright EPFL and Lightbend, Inc.
 *
 * Licensed under Apache License 2.0
 * (http://www.apache.org/licenses/LICENSE-2.0).
 *
 * See the docs/LICENSE.md file in the root of this source tree
 * for more information regarding copyright ownership
 */

import type { DiffComputation } from "@fncts/base/data/Diff/env";
import type { EqualsContext } from "@fncts/base/data/Equatable";

import { succeedNow } from "@fncts/base/control/Pure/core";
import { diffIterable } from "@fncts/base/data/Diff/api";
import { different } from "@fncts/base/data/Diff/DiffResult/constructors";

export const ListTypeId = Symbol.for("fncts.List");
export type ListTypeId = typeof ListTypeId;

/**
 * @@ type fncts.List.Cons
 * @@ companion fncts.ConsOps
 */
export class Cons<A> implements Iterable<A>, Equatable {
  readonly _tag                     = "Cons";
  readonly [ListTypeId]: ListTypeId = ListTypeId;
  constructor(
    readonly head: A,
    public tail: List<A> = _Nil,
  ) {}

  [Symbol.diff](actual: unknown): DiffComputation {
    return isList(actual) ? diffIterable(this, actual, { label: "List" }) : succeedNow(different(this, actual));
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return (
      isList(that) &&
      that._tag === "Cons" &&
      context.comparator(this.head, that.head) &&
      context.comparator(this.tail, that.tail)
    );
  }

  /**
   * Iterates elements from this node through the tail.
   */
  [Symbol.iterator](): Iterator<A> {
    let done = false;

    let these: List<A> = this;
    return {
      next() {
        if (done) {
          return this.return!();
        }
        if (these.isEmpty()) {
          done = true;
          return this.return!();
        }
        const value: A = these.head;
        these          = these.tail;
        return { done, value };
      },
      return(value?: unknown) {
        if (!done) {
          done = true;
        }
        return { done: true, value };
      },
    };
  }
}

/**
 * @@ type fncts.List.Nil
 * @@ companion fncts.NilOps
 */
export class Nil<A> implements Iterable<A>, Equatable {
  readonly _tag                     = "Nil";
  readonly [ListTypeId]: ListTypeId = ListTypeId;

  [Symbol.diff](actual: unknown): DiffComputation {
    return isList(actual) ? diffIterable(this, actual, { label: "List" }) : succeedNow(different(this, actual));
  }

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    return isList(that) && that._tag === "Nil";
  }

  /**
   * Returns an iterator that is immediately done.
   */
  [Symbol.iterator](): Iterator<A> {
    return {
      next() {
        return { done: true, value: undefined };
      },
    };
  }
}

/**
 * @@ static fncts.ListOps is
 */
export function isList(u: unknown): u is List<unknown> {
  return isObject(u) && ListTypeId in u;
}

export const _Nil = new Nil<never>();

/**
 * @@ type fncts.List
 */
export type List<A> = Cons<A> | Nil<A>;

/**
 * @@ type fncts.ListOps
 */
export interface ListOps {}

export const List: ListOps = {};

/**
 * @@ fluent fncts.List isEmpty
 */
export function isEmpty<A>(list: List<A>): list is Nil<A> {
  return list._tag === "Nil";
}

/**
 * @@ fluent fncts.List isNonEmpty
 */
export function isNonEmpty<A>(list: List<A>): list is Cons<A> {
  return list._tag === "Cons";
}
