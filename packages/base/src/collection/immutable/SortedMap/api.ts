import type { SortedMapIterable } from "@fncts/base/collection/immutable/SortedMap/iterator";
import type { RBNode } from "@fncts/base/collection/immutable/SortedMap/node";
import type { Ord, Ordering, Semigroup } from "@fncts/base/typeclass";

import { SortedMap } from "@fncts/base/collection/immutable/SortedMap/definition";
import {
  balanceModifiedPath,
  isEmptyNode,
  rebuildModifiedPath,
} from "@fncts/base/collection/immutable/SortedMap/internal";
import { SortedMapIterator } from "@fncts/base/collection/immutable/SortedMap/iterator";
import { Color, Leaf, Node } from "@fncts/base/collection/immutable/SortedMap/node";
import { Stack } from "@fncts/base/internal/Stack";

/**
 * @@ fluent fncts.SortedMap find
 */
export function find<V, K>(m: SortedMap<K, V>, key: K, direction: 0 | 1 = 0): SortedMapIterable<K, V> {
  return {
    ord: m.ord,
    [Symbol.iterator]() {
      const cmp = m.ord.compare;
      let n     = m.root;
      const stack: Array<Node<K, V>> = [];
      while (n) {
        const d = cmp(key, n.key);
        stack.push(n);
        switch (d) {
          case 0: {
            return new SortedMapIterator(m, stack, direction);
          }
          case -1: {
            n = n.left;
            break;
          }
          case 1: {
            n = n!.right;
            break;
          }
        }
      }
      return new SortedMapIterator(m, [], direction);
    },
  };
}

/**
 * Iterates through the elements of the map inorder, performing the given function for each element
 *
 * @@ fluent fncts.SortedMap forEach
 */
export function forEach<K, V>(self: SortedMap<K, V>, visit: (key: K, value: V) => void): void {
  if (self.root) {
    self.visitFull((k, v) => {
      visit(k, v);
      return Nothing();
    });
  }
}

/**
 * @@ fluent fncts.SortedMap forEachBetween
 */
export function forEachBetween<K, V>(self: SortedMap<K, V>, min: K, max: K, visit: (k: K, v: V) => void): void {
  if (self.root) {
    self.visitBetween(min, max, (k, v) => {
      visit(k, v);
      return Nothing();
    });
  }
}

/**
 * @@ fluent fncts.SortedMap forEachLte
 */
export function forEachLte<K, V>(self: SortedMap<K, V>, max: K, visit: (k: K, v: V) => void): void {
  if (self.root) {
    self.visitLte(max, (k, v) => {
      visit(k, v);
      return Nothing();
    });
  }
}

/**
 * @@ fluent fncts.SortedMap forEachLt
 */
export function forEachLt<K, V>(self: SortedMap<K, V>, max: K, visit: (k: K, v: V) => void): void {
  if (self.root) {
    self.visitLt(max, (k, v) => {
      visit(k, v);
      return Nothing();
    });
  }
}

/**
 * @@ fluent fncts.SortedMap forEachGte
 */
export function forEachGte<K, V>(self: SortedMap<K, V>, min: K, visit: (k: K, v: V) => void): void {
  if (self.root) {
    self.visitGte(min, (k, v) => {
      visit(k, v);
      return Nothing();
    });
  }
}

/**
 * @@ fluent fncts.SortedMap forEachGt
 */
export function forEachGt<K, V>(self: SortedMap<K, V>, min: K, visit: (k: K, v: V) => void): void {
  if (self.root) {
    self.visitGt(min, (k, v) => {
      visit(k, v);
      return Nothing();
    });
  }
}

/**
 * Searches the map for a given key, returning it's value, if it exists
 *
 * @@ fluent fncts.SortedMap get
 */
export function get<V, K>(self: SortedMap<K, V>, key: K): Maybe<V> {
  const cmp = self.ord.compare;
  let n     = self.root;
  while (n) {
    const d = cmp(key, n.key);
    switch (d) {
      case 0: {
        return Just(n.value);
      }
      case -1: {
        n = n.left;
        break;
      }
      case 1: {
        n = n.right;
        break;
      }
    }
  }
  return Nothing();
}

/**
 * Searches the map and returns the first value in sorted order that is > key, if it exists
 *
 * @@ fluent fncts.SortedMap getGt
 */
export function getGt<V, K>(self: SortedMap<K, V>, key: K): Maybe<V> {
  const cmp     = self.ord.compare;
  let n         = self.root;
  let lastValue = Nothing<V>();
  while (n) {
    const d = cmp(key, n.key);
    if (d < 0) {
      lastValue = Just(n.value);
      n         = n.left;
    } else {
      if (lastValue.isJust()) {
        break;
      }
      n = n.right;
    }
  }
  return lastValue;
}

/**
 * Searches the map and returns the first value in sorted order that is < key, if it exists
 *
 * @@ fluent fncts.SortedMap getLt
 */
export function getLt<V, K>(self: SortedMap<K, V>, key: K): Maybe<V> {
  const cmp     = self.ord.compare;
  let n         = self.root;
  let lastValue = Nothing<V>();
  while (n) {
    const d = cmp(key, n.key);
    if (d > 0) {
      lastValue = Just(n.value);
    }
    if (d <= 0) {
      n = n.left;
    } else {
      n = n.right;
    }
  }
  return lastValue;
}

/**
 * Searches the map and returns the first value in sorted order that is <= key, if it exists
 *
 * @@ fluent fncts.SortedMap getLte
 */
export function getLte<V, K>(self: SortedMap<K, V>, key: K): Maybe<V> {
  const cmp     = self.ord.compare;
  let n         = self.root;
  let lastValue = Nothing<V>();
  while (n) {
    const d = cmp(key, n.key);
    if (d >= 0) {
      lastValue = Just(n.value);
      n         = n.right;
    } else {
      n = n.left;
    }
  }
  return lastValue;
}

/**
 * Searches the map and returns the first value in sorted order that is >= key, if it exists
 *
 * @@ fluent fncts.SortedMap getGte
 */
export function getGte<V, K>(self: SortedMap<K, V>, key: K): Maybe<V> {
  const cmp     = self.ord.compare;
  let n         = self.root;
  let lastValue = Nothing<V>();
  while (n) {
    const d = cmp(key, n.key);
    if (d <= 0) {
      lastValue = Just(n.value);
      n         = n.left;
    } else {
      if (lastValue.isJust()) {
        break;
      }
      n = n.right;
    }
  }
  return lastValue;
}

/**
 * Inserts an element into the correct position in the map.
 * This function inserts duplicate keys. For one that combines duplicate key's values,
 * see `insertWith`
 *
 * @@ fluent fncts.SortedMap set
 */
export function set<K, V>(self: SortedMap<K, V>, key: K, value: V): SortedMap<K, V> {
  const cmp = self.ord.compare;
  const nodeStack: Array<Node<K, V>> = [];
  const orderStack: Array<Ordering>  = [];
  let n: RBNode<K, V>                = self.root;
  while (n) {
    const d = cmp(key, n.key);
    nodeStack.push(n);
    orderStack.push(d);
    if (d <= 0) {
      n = n.left;
    } else {
      n = n.right;
    }
  }
  nodeStack.push(new Node(Color.R, Leaf, key, value, Leaf, 1));
  rebuildModifiedPath(nodeStack, orderStack);
  balanceModifiedPath(nodeStack);
  return new SortedMap(self.ord, nodeStack[0]!);
}

/**
 * Inserts an element into the correct position in the map, combining the values of keys of equal ordering
 * with a `Semigroup` instance
 *
 * @@ fluent fncts.SortedMap setWith
 */
export function setWith<K, V>(
  self: SortedMap<K, V>,
  key: K,
  value: V,
  /** @@ auto */ S: Semigroup<V>,
): SortedMap<K, V> {
  if (isEmptyNode(self.root)) {
    return new SortedMap(self.ord, new Node(Color.R, Leaf, key, value, Leaf, 1));
  }
  const com = S.combine;
  const cmp = self.ord.compare;
  const nodeStack: Array<Node<K, V>> = [];
  const orderStack: Array<1 | -1>    = [];
  let n: RBNode<K, V>                = self.root;
  let cv: V | null                   = null;
  while (n && !cv) {
    const d = cmp(key, n.key);
    nodeStack.push(n);
    switch (d) {
      case -1: {
        orderStack.push(d);
        n = n.left;
        break;
      }
      case 1: {
        orderStack.push(d);
        n = n.right;
        break;
      }
      case 0: {
        cv = com(n.value, value);
        break;
      }
    }
  }
  if (cv) {
    const u                         = nodeStack[nodeStack.length - 1]!;
    const updated                   = new Node(u.color, u.left, u.key, cv, u.right, u.count);
    nodeStack[nodeStack.length - 1] = updated;
    rebuildModifiedPath(nodeStack, orderStack, 0);
  } else {
    nodeStack.push(new Node(Color.R, Leaf, key, value, Leaf, 1));
    rebuildModifiedPath(nodeStack, orderStack);
    balanceModifiedPath(nodeStack);
  }
  return new SortedMap(self.ord, nodeStack[0]!);
}

/**
 * @@ getter fncts.SortedMap isEmpty
 */
export function isEmpty<K, V>(self: SortedMap<K, V>): boolean {
  return self.root === Leaf;
}

/**
 * @@ getter fncts.SortedMap isNonEmpty
 */
export function isNonEmpty<K, V>(self: SortedMap<K, V>): boolean {
  return self.root !== Leaf;
}

/**
 * @@ static fncts.SortedMapOps make
 */
export function make<K, V>(/** @@ auto */ ord: Ord<K>) {
  return new SortedMap<K, V>(ord, null);
}

/**
 * @@ fluent fncts.SortedMap has
 */
export function has<V, K>(self: SortedMap<K, V>, key: K): boolean {
  return self.get(key).isJust();
}

/**
 * Removes an element from the map
 *
 * @@ fluent fncts.SortedMap remove
 */
export function remove<V, K>(self: SortedMap<K, V>, key: K): SortedMap<K, V> {
  const iter = self.find(key)[Symbol.iterator]();
  return iter.isEmpty ? self : iter.remove();
}

/**
 * @@ fluent fncts.SortedMap visitFull
 */
export function visitFull<K, V, A>(self: SortedMap<K, V>, visit: (key: K, value: V) => Maybe<A>): Maybe<A> {
  let current: RBNode<K, V>      = self.root;
  const stack: Stack<Node<K, V>> = Stack();
  let done = false;
  while (!done) {
    if (current) {
      stack.push(current);
      current = current.left;
    } else if (stack.hasNext) {
      const value = stack.pop()!;
      const v     = visit(value.key, value.value);
      if (v.isJust()) {
        return v;
      }
      current = value.right;
    } else {
      done = true;
    }
  }
  return Nothing();
}

/**
 * @@ fluent fncts.SortedMap visitLte
 */
export function visitLte<K, V, A>(self: SortedMap<K, V>, max: K, visit: (k: K, v: V) => Maybe<A>): Maybe<A> {
  let current: RBNode<K, V>      = self.root;
  const stack: Stack<Node<K, V>> = Stack();
  let done  = false;
  const cmp = self.ord.compare;
  while (!done) {
    if (current) {
      stack.push(current);
      current = current.left;
    } else if (stack.hasNext) {
      const next = stack.pop()!;
      if (cmp(next.key, max) > 0) {
        break;
      }
      const v = visit(next.key, next.value);
      if (v.isJust()) {
        return v;
      }
      current = next.right;
    } else {
      done = true;
    }
  }
  return Nothing();
}

/**
 * @@ fluent fncts.SortedMap visitLt
 */
export function visitLt<K, V, A>(self: SortedMap<K, V>, max: K, visit: (k: K, v: V) => Maybe<A>): Maybe<A> {
  let current: RBNode<K, V>      = self.root;
  const stack: Stack<Node<K, V>> = Stack();
  let done  = false;
  const cmp = self.ord.compare;
  while (!done) {
    if (current) {
      stack.push(current);
      current = current.left;
    } else if (stack.hasNext) {
      const next = stack.pop()!;
      if (cmp(next.key, max) >= 0) {
        break;
      }
      const v = visit(next.key, next.value);
      if (v.isJust()) {
        return v;
      }
      current = next.right;
    } else {
      done = true;
    }
  }
  return Nothing();
}

/**
 * @@ fluent fncts.SortedMap visitGte
 */
export function visitGte<K, V, A>(self: SortedMap<K, V>, min: K, visit: (k: K, v: V) => Maybe<A>): Maybe<A> {
  let current: RBNode<K, V>      = self.root;
  const stack: Stack<Node<K, V>> = Stack();
  let done  = false;
  const cmp = self.ord.compare;
  while (!done) {
    if (current) {
      stack.push(current);
      if (cmp(current.key, min) >= 0) {
        current = current.left;
      } else {
        current = null;
      }
    } else if (stack.hasNext) {
      const next = stack.pop()!;
      if (cmp(next.key, min) >= 0) {
        const v = visit(next.key, next.value);
        if (v.isJust()) {
          return v;
        }
      }
      current = next.right;
    } else {
      done = true;
    }
  }
  return Nothing();
}

/**
 * @@ fluent fncts.SortedMap visitGt
 */
export function visitGt<K, V, A>(self: SortedMap<K, V>, min: K, visit: (k: K, v: V) => Maybe<A>): Maybe<A> {
  let current: RBNode<K, V>      = self.root;
  const stack: Stack<Node<K, V>> = Stack();
  let done  = false;
  const cmp = self.ord.compare;
  while (!done) {
    if (current) {
      stack.push(current);
      if (cmp(current.key, min) > 0) {
        current = current.left;
      } else {
        current = null;
      }
    } else if (stack.hasNext) {
      const next = stack.pop()!;
      if (cmp(next.key, min) > 0) {
        const v = visit(next.key, next.value);
        if (v.isJust()) {
          return v;
        }
      }
      current = next.right;
    } else {
      done = true;
    }
  }
  return Nothing();
}

/**
 * @@ fluent fncts.SortedMap visitBetween
 */
export function visitBetween<K, V, A>(
  self: SortedMap<K, V>,
  min: K,
  max: K,
  visit: (k: K, v: V) => Maybe<A>,
): Maybe<A> {
  let current: RBNode<K, V>      = self.root;
  const stack: Stack<Node<K, V>> = Stack();
  let done  = false;
  const cmp = self.ord.compare;
  while (!done) {
    if (current) {
      stack.push(current);
      if (cmp(min, current.key) <= 0) {
        current = current.left;
      } else {
        current = null;
      }
    } else if (stack.hasNext) {
      const next = stack.pop()!;
      if (cmp(max, next.key) > 0) {
        if (cmp(min, next.key) <= 0) {
          const v = visit(next.key, next.value);
          if (v.isJust()) {
            return v;
          }
        }
      }
      current = next.right;
    } else {
      done = true;
    }
  }
  return Nothing();
}

/**
 * @@ getter fncts.SortedMap size
 */
export function size<K, V>(self: SortedMap<K, V>): number {
  return self.root?.count ?? 0;
}
