import type { Node } from "@fncts/base/collection/immutable/HashSet/internal";
import type { DiffComputation } from "@fncts/base/data/Diff/env";

import { succeedNow } from "@fncts/base/control/Pure/core";
import { diffSetEntries } from "@fncts/base/data/Diff/api";
import { different } from "@fncts/base/data/Diff/DiffResult/constructors";
import { identity } from "@fncts/base/data/function";
import { isEmptyNode } from "@fncts/base/internal/HashTrie";
import * as P from "@fncts/base/typeclass";

export const HashSetVariance = Symbol.for("fncts.HashSet.Variance");
export type HashSetVariance = typeof HashSetVariance;

export const HashSetTypeId = Symbol.for("fncts.HashSet");
export type HashSetTypeId = typeof HashSetTypeId;

/**
 * @@ type fncts.HashSet
 * @@ companion fncts.HashSetOps
 */
export class HashSet<in out A> implements Iterable<A>, P.Hashable, P.Equatable {
  get [HashSetTypeId](): HashSetTypeId {
    return HashSetTypeId;
  }
  declare [HashSetVariance]: {
    readonly _A: (_: A) => A;
  };

  constructor(
    /**
     * @internal
     */
    public _editable: boolean,
    /**
     * @internal
     */
    public _edit: number,
    /**
     * @internal
     */
    readonly config: P.HashEq<A>,
    /**
     * @internal
     */
    public _root: Node<A>,
    /**
     * @internal
     */
    public _size: number,
  ) {}

  get size(): number {
    return this._size;
  }

  [Symbol.iterator](): Iterator<A> {
    return new HashSetIterator(this, identity);
  }

  get [Symbol.hash](): number {
    return Hashable.iterator(this[Symbol.iterator]());
  }

  [Symbol.diff](actual: unknown): DiffComputation {
    if (!isHashSet(actual)) {
      return succeedNow(different(this, actual));
    }
    return diffSetEntries(this, actual as HashSet<A>, {
      label: "HashSet",
      hash: this.config.hash,
      equals: (a, b) => this.config.equals(a, b),
    });
  }

  [Symbol.equals](other: unknown): boolean {
    return (
      isHashSet(other) &&
      this._size === other._size &&
      (this as Iterable<A>).corresponds(other, P.Equatable.strictEquals)
    );
  }
}

/**
 * @@ static fncts.HashSetOps is
 */
export function isHashSet<A>(u: Iterable<A>): u is HashSet<A>;
export function isHashSet(u: unknown): u is HashSet<unknown>;
export function isHashSet(u: unknown): u is HashSet<unknown> {
  return hasInheritedTypeId(u, HashSetTypeId);
}

class HashSetIterator<A, T> implements IterableIterator<T> {
  v: VisitResult<A, T> | undefined;

  constructor(
    readonly set: HashSet<A>,
    readonly f: (node: A) => T,
  ) {
    this.v = visitLazy(this.set._root, this.f, undefined);
  }

  next(): IteratorResult<T> {
    if (this.v === undefined) {
      return { done: true, value: undefined };
    }
    const v0 = this.v.value;
    this.v   = applyCont(this.v.cont);
    return { done: false, value: v0 };
  }

  [Symbol.iterator](): IterableIterator<T> {
    return new HashSetIterator(this.set, this.f);
  }
}

type Cont<V, A> = [len: number, children: Array<Node<V>>, i: number, f: (node: V) => A, cont: Cont<V, A>] | undefined;

function applyCont<V, A>(cont: Cont<V, A>) {
  return cont ? visitLazyChildren(cont[0], cont[1], cont[2], cont[3], cont[4]) : undefined;
}

function visitLazyChildren<V, A>(
  len: number,
  children: Node<V>[],
  i: number,
  f: (node: V) => A,
  cont: Cont<V, A>,
): VisitResult<V, A> | undefined {
  while (i < len) {
    const child = children[i++];
    if (child && !isEmptyNode(child)) {
      return visitLazy(child, f, [len, children, i, f, cont]);
    }
  }
  return applyCont(cont);
}

interface VisitResult<V, A> {
  value: A;
  cont: Cont<V, A>;
}

/**
 * Visit each leaf lazily
 */
function visitLazy<V, A>(
  node: Node<V>,
  f: (node: V) => A,
  cont: Cont<V, A> = undefined,
): VisitResult<V, A> | undefined {
  switch (node._tag) {
    case "LeafNode": {
      return {
        value: f(node.value),
        cont,
      };
    }
    case "CollisionNode":
    case "ArrayNode":
    case "IndexedNode": {
      const children = node.children;
      return visitLazyChildren(children.length, children, 0, f, cont);
    }
    default: {
      return applyCont(cont);
    }
  }
}
