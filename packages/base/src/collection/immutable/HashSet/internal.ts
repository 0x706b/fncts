import type { LeafOps, Node as TrieNode } from "@fncts/base/internal/HashTrie";

import { _EmptyNode, canEditNode } from "@fncts/base/internal/HashTrie";

export type Node<A> = TrieNode<LeafNode<A>>;

export class LeafNode<A> {
  readonly _tag = "LeafNode";
  constructor(
    public edit: number,
    public hash: number,
    public value: A,
  ) {}
}

export const setLeafOps: LeafOps<any, LeafNode<any>, boolean> = {
  getKey(leaf) {
    return leaf.value;
  },
  updateLeaf(edit, hash, value, remove, leaf) {
    if (leaf === undefined) {
      return remove ? _EmptyNode : new LeafNode(edit, hash, value);
    }
    if (remove) {
      return _EmptyNode;
    }
    if (value === leaf.value) {
      return leaf;
    }
    if (canEditNode(edit, leaf)) {
      leaf.value = value;
      return leaf;
    }
    return new LeafNode(edit, hash, value);
  },
};
