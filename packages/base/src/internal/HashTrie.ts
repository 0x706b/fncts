/*
 * -------------------------------------------------------------------------------------------------
 * Shared Hash Array Mapped Trie Internals
 * -------------------------------------------------------------------------------------------------
 */

/* Configuration */
export const SIZE           = 5;
export const BUCKET_SIZE    = Math.pow(2, SIZE);
export const MASK           = BUCKET_SIZE - 1;
export const MAX_INDEX_NODE = BUCKET_SIZE / 2;

export const MIN_ARRAY_NODE = BUCKET_SIZE / 4;

/* Array Operations */

export function arrayUpdate<A>(mutate: boolean, at: number, v: A, arr: A[]) {
  let out = arr;
  if (!mutate) {
    const len = arr.length;
    out       = new Array(len);
    for (let i = 0; i < len; ++i) out[i] = arr[i]!;
  }
  out[at] = v;
  return out;
}

export function arraySpliceOut<A>(mutate: boolean, at: number, arr: A[]) {
  const newLen = arr.length - 1;
  let i        = 0;
  let g        = 0;
  let out      = arr;
  if (mutate) {
    i = g = at;
  } else {
    out = new Array(newLen);
    while (i < at) out[g++] = arr[i++]!;
  }
  ++i;
  while (i <= newLen) out[g++] = arr[i++]!;
  if (mutate) {
    out.length = newLen;
  }
  return out;
}

export function arraySpliceIn<A>(mutate: boolean, at: number, v: A, arr: A[]) {
  const len = arr.length;
  if (mutate) {
    let i = len;
    while (i > at) arr[i--] = arr[i]!;
    arr[at] = v;
    return arr;
  }
  let i = 0,
    g = 0;
  const out = new Array<A>(len + 1);
  while (i < at) out[g++] = arr[i++]!;
  out[at] = v;
  while (i < len) out[++g] = arr[i++]!;
  return out;
}

/* Bitwise Operations */

/**
 * Hamming weight.
 *
 * Taken from: http://jsperf.com/hamming-weight
 */
export function popcount(x: number) {
  x -= (x >> 1) & 0x55555555;
  x  = (x & 0x33333333) + ((x >> 2) & 0x33333333);
  x  = (x + (x >> 4)) & 0x0f0f0f0f;
  x += x >> 8;
  x += x >> 16;
  return x & 0x7f;
}

export function hashFragment(shift: number, h: number) {
  return (h >>> shift) & MASK;
}

export function toBitmap(x: number) {
  return 1 << x;
}

export function fromBitmap(bitmap: number, bit: number) {
  return popcount(bitmap & (bit - 1));
}

/*
 * -------------------------------------------------------------------------------------------------
 * Node
 * -------------------------------------------------------------------------------------------------
 */

export interface SizeRef {
  value: number;
}

export type KeyEq<K> = (y: K) => (x: K) => boolean;

export interface TrieLeaf {
  readonly _tag: "LeafNode";
  readonly edit: number;
  readonly hash: number;
}

export interface LeafOps<K, L extends TrieLeaf, U> {
  getKey(leaf: L): K;
  updateLeaf(edit: number, hash: number, key: K, update: U, leaf: L | undefined): L | EmptyNode;
}

export type Node<L extends TrieLeaf> = EmptyNode | L | CollisionNode<L> | IndexedNode<L> | ArrayNode<L>;

export class EmptyNode {
  readonly _tag = "EmptyNode";
}

export const _EmptyNode = new EmptyNode();

export function isEmptyNode(a: unknown): a is EmptyNode {
  return a === _EmptyNode;
}

export function isLeaf<L extends TrieLeaf>(node: Node<L>): node is EmptyNode | L | CollisionNode<L> {
  return isEmptyNode(node) || node._tag === "LeafNode" || node._tag === "CollisionNode";
}

export function canEditNode<L extends TrieLeaf>(edit: number, node: Node<L>): boolean {
  return isEmptyNode(node) ? false : edit === node.edit;
}

export class CollisionNode<L extends TrieLeaf> {
  readonly _tag = "CollisionNode";
  constructor(
    public edit: number,
    public hash: number,
    public children: Array<L>,
  ) {}
}

export class IndexedNode<L extends TrieLeaf> {
  readonly _tag = "IndexedNode";
  constructor(
    public edit: number,
    public mask: number,
    public children: Array<Node<L>>,
  ) {}
}

export class ArrayNode<L extends TrieLeaf> {
  readonly _tag = "ArrayNode";
  constructor(
    public edit: number,
    public size: number,
    public children: Array<Node<L>>,
  ) {}
}

/*
 * -------------------------------------------------------------------------------------------------
 * Update Engine
 * -------------------------------------------------------------------------------------------------
 */

export function modifyNode<K, L extends TrieLeaf, U>(
  node: Node<L>,
  ops: LeafOps<K, L, U>,
  edit: number,
  keyEq: KeyEq<K>,
  shift: number,
  update: U,
  hash: number,
  key: K,
  size: SizeRef,
): Node<L> {
  switch (node._tag) {
    case "EmptyNode": {
      const next = ops.updateLeaf(edit, hash, key, update, undefined);
      if (isEmptyNode(next)) return _EmptyNode;
      ++size.value;
      return next;
    }
    case "LeafNode": {
      if (keyEq(key)(ops.getKey(node))) {
        const next = ops.updateLeaf(edit, hash, key, update, node);
        if (isEmptyNode(next)) {
          --size.value;
          return _EmptyNode;
        }
        return next;
      }
      const next = ops.updateLeaf(edit, hash, key, update, undefined);
      if (isEmptyNode(next)) return node;
      ++size.value;
      return mergeLeaves(edit, shift, node.hash, node, hash, next);
    }
    case "CollisionNode": {
      if (hash === node.hash) {
        const canEdit = canEditNode(edit, node);
        const list    = updateCollisionList(ops, canEdit, edit, keyEq, node.hash, node.children, update, key, size);
        if (list.length === 0) return _EmptyNode;
        if (list.length === 1) return list[0]!;
        if (list === node.children) return node;
        return new CollisionNode(edit, node.hash, list);
      }
      const next = ops.updateLeaf(edit, hash, key, update, undefined);
      if (isEmptyNode(next)) return node;
      ++size.value;
      return mergeLeaves(edit, shift, node.hash, node, hash, next);
    }
    case "IndexedNode": {
      const mask     = node.mask;
      const children = node.children;
      const frag     = hashFragment(shift, hash);
      const bit      = toBitmap(frag);
      const indx     = fromBitmap(mask, bit);
      const exists   = mask & bit;
      const current  = exists ? children[indx]! : _EmptyNode;
      const child    = modifyNode(current, ops, edit, keyEq, shift + SIZE, update, hash, key, size);

      if (current === child) return node;

      const canEdit = canEditNode(edit, node);
      let bitmap    = mask;
      let newChildren;
      if (exists && isEmptyNode(child)) {
        // remove
        bitmap &= ~bit;
        if (!bitmap) return _EmptyNode;
        if (children.length <= 2 && isLeaf(children[indx ^ 1]!)) return children[indx ^ 1]!; // collapse

        newChildren = arraySpliceOut(canEdit, indx, children);
      } else if (!exists && !isEmptyNode(child)) {
        // add
        if (children.length >= MAX_INDEX_NODE) return expand(edit, frag, child, mask, children);

        bitmap     |= bit;
        newChildren = arraySpliceIn(canEdit, indx, child, children);
      } else {
        // modify
        newChildren = arrayUpdate(canEdit, indx, child, children);
      }

      if (canEdit) {
        node.mask     = bitmap;
        node.children = newChildren;
        return node;
      }
      return new IndexedNode(edit, bitmap, newChildren);
    }
    case "ArrayNode": {
      let count      = node.size;
      const children = node.children;
      const frag     = hashFragment(shift, hash);
      const child    = children[frag] ?? _EmptyNode;
      const newChild = modifyNode(child, ops, edit, keyEq, shift + SIZE, update, hash, key, size);

      if (child === newChild) return node;

      const canEdit = canEditNode(edit, node);
      let newChildren;
      if (isEmptyNode(child) && !isEmptyNode(newChild)) {
        // add
        ++count;
        newChildren = arrayUpdate(canEdit, frag, newChild, children);
      } else if (!isEmptyNode(child) && isEmptyNode(newChild)) {
        // remove
        --count;
        if (count <= MIN_ARRAY_NODE) {
          return pack(edit, count, frag, children);
        }
        newChildren = arrayUpdate(canEdit, frag, _EmptyNode, children);
      } else {
        // modify
        newChildren = arrayUpdate(canEdit, frag, newChild, children);
      }

      if (canEdit) {
        node.size     = count;
        node.children = newChildren;
        return node;
      }
      return new ArrayNode(edit, count, newChildren);
    }
  }
}

function updateCollisionList<K, L extends TrieLeaf, U>(
  ops: LeafOps<K, L, U>,
  mutate: boolean,
  edit: number,
  keyEq: KeyEq<K>,
  hash: number,
  list: Array<L>,
  update: U,
  key: K,
  size: SizeRef,
): Array<L> {
  const len = list.length;
  for (let i = 0; i < len; ++i) {
    const child = list[i]!;
    if (keyEq(key)(ops.getKey(child))) {
      const next = ops.updateLeaf(edit, hash, key, update, child);
      if (next === child) return list;
      if (isEmptyNode(next)) {
        --size.value;
        return arraySpliceOut(mutate, i, list);
      }
      return arrayUpdate(mutate, i, next, list);
    }
  }

  const next = ops.updateLeaf(edit, hash, key, update, undefined);
  if (isEmptyNode(next)) return list;
  ++size.value;
  return arrayUpdate(mutate, len, next, list);
}

function pack<L extends TrieLeaf>(edit: number, count: number, removed: number, elements: Array<Node<L>>) {
  const children = new Array<Node<L>>(count);
  let g          = 0;
  let bitmap     = 0;
  for (let i = 0, len = elements.length; i < len; ++i) {
    if (i !== removed) {
      const elem = elements[i];
      if (elem && !isEmptyNode(elem)) {
        children[g++] = elem;
        bitmap       |= 1 << i;
      }
    }
  }
  return new IndexedNode(edit, bitmap, children);
}

function expand<L extends TrieLeaf>(
  edit: number,
  frag: number,
  child: Node<L>,
  bitmap: number,
  subNodes: Array<Node<L>>,
) {
  const arr = [];
  let bit   = bitmap;
  let count = 0;
  for (let i = 0; bit; ++i) {
    if (bit & 1) arr[i] = subNodes[count++]!;
    bit >>>= 1;
  }
  arr[frag] = child;
  return new ArrayNode(edit, count + 1, arr);
}

function mergeLeaves<L extends TrieLeaf>(
  edit: number,
  shift: number,
  h1: number,
  n1: Node<L>,
  h2: number,
  n2: L,
): Node<L> {
  if (h1 === h2) return new CollisionNode(edit, h1, [n2, n1 as L]);

  const subH1 = hashFragment(shift, h1);
  const subH2 = hashFragment(shift, h2);

  return new IndexedNode(
    edit,
    toBitmap(subH1) | toBitmap(subH2),
    subH1 === subH2 ? [mergeLeaves(edit, shift + SIZE, h1, n1, h2, n2)] : subH1 < subH2 ? [n1, n2] : [n2, n1],
  );
}
