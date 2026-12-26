import type { LeafOps, Node as TrieNode } from "@fncts/base/internal/HashTrie";

import { _EmptyNode, canEditNode } from "@fncts/base/internal/HashTrie";

export type Node<K, V> = TrieNode<LeafNode<K, V>>;

export type UpdateFn<V> = (v: Maybe<V>) => Maybe<V>;

export class LeafNode<K, V> {
  readonly _tag = "LeafNode";
  constructor(
    readonly edit: number,
    readonly hash: number,
    readonly key: K,
    public value: Maybe<V>,
  ) {}
}

export const mapLeafOps: LeafOps<any, LeafNode<any, any>, UpdateFn<any>> = {
  getKey(leaf) {
    return leaf.key;
  },
  updateLeaf(edit, hash, key, f, leaf) {
    if (leaf === undefined) {
      const v = f(Nothing());
      return v.isNothing() ? _EmptyNode : new LeafNode(edit, hash, key, v);
    }
    const v = f(leaf.value);
    if (v === leaf.value || (v.isJust() && leaf.value.isJust() && v.value === leaf.value.value)) {
      return leaf;
    }
    if (v.isNothing()) {
      return _EmptyNode;
    }
    if (canEditNode(edit, leaf)) {
      leaf.value = v;
      return leaf;
    }
    return new LeafNode(edit, hash, key, v);
  },
};
