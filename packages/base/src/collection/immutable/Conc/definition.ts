import type { DiffComputation } from "@fncts/base/data/Diff/env";

import { succeedNow } from "@fncts/base/control/Pure/core";
import { diffIterable } from "@fncts/base/data/Diff/api";
import { different } from "@fncts/base/data/Diff/DiffResult/constructors";
import { AtomicReference } from "@fncts/base/internal/AtomicReference";

import { Iterable } from "../../Iterable/definition.js";
export const MAX_CONC_DEPTH     = 256;
export const MAX_ARRAY_LENGTH   = 2 ** 32 - 1;
export const BUFFER_SIZE        = 64;
export const UPDATE_BUFFER_SIZE = 256;
export const ConcTypeId         = Symbol.for("fncts.Conc");
export type ConcTypeId = typeof ConcTypeId;
export const enum ConcTag {
  Empty = "Empty",
  Concat = "Concat",
  AppendN = "AppendN",
  PrependN = "PrependN",
  Update = "Update",
  Slice = "Slice",
  Singleton = "Singleton",
  Chunk = "Chunk",
  ByteChunk = "ByteChunk",
}

/**
 * @@ type fncts.Conc
 * @@ companion fncts.ConcOps
 */
export abstract class Conc<A> implements Iterable<A>, Hashable, Equatable {
  declare _A: () => A;

  get [ConcTypeId](): ConcTypeId {
    return ConcTypeId;
  }
  abstract readonly length: number;
  abstract [Symbol.iterator](): Iterator<A>;

  [Symbol.diff](actual: unknown): DiffComputation {
    return diffConc(this, actual);
  }

  get [Symbol.hash](): number {
    return Hashable.iterator(this[Symbol.iterator]());
  }

  [Symbol.equals](that: unknown): boolean {
    return Conc.is(that) && (this as Conc<A>).corresponds(that, Equatable.strictEquals);
  }
}

function diffConc(expected: Iterable<unknown>, actual: unknown): DiffComputation {
  return isConc(actual) ? diffIterable(expected, actual, { label: "Conc" }) : succeedNow(different(expected, actual));
}

abstract class ConcImplementation<A> implements Iterable<A> {
  [Symbol.diff](actual: unknown): DiffComputation {
    return diffConc(this, actual);
  }

  get [ConcTypeId](): ConcTypeId {
    return ConcTypeId;
  }
  declare _A: () => A;
  get [Symbol.hash](): number {
    return Hashable.iterator(this[Symbol.iterator]());
  }

  [Symbol.equals](that: unknown): boolean {
    return Conc.is(that) && (this as Conc<A>).corresponds(that, Equatable.strictEquals);
  }

  abstract readonly length: number;
  abstract readonly binary: boolean;
  abstract get(n: number): A;
  abstract copyToArray(n: number, dest: Array<A> | Uint8Array): void;
  abstract readonly left: ConcImplementation<A>;
  abstract readonly right: ConcImplementation<A>;

  readonly depth: number       = 0;
  readonly concatDepth: number = 0;

  arrayIterator(): Iterator<ArrayLike<A>> {
    return this.materialize().arrayIterator();
  }

  reverseArrayIterator(): Iterator<ArrayLike<A>> {
    return this.materialize().reverseArrayIterator();
  }

  [Symbol.iterator](): Iterator<A> {
    return this.materialize()[Symbol.iterator]();
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    this.materialize().forEach(startIndex, f);
  }

  private arrayLikeCache: ArrayLike<unknown> | undefined;

  arrayLike(): ArrayLike<A> {
    if (this.arrayLikeCache) {
      return this.arrayLikeCache as ArrayLike<A>;
    }
    const arr = this.binary ? alloc(this.length) : Array<A>(this.length);
    this.copyToArray(0, arr);
    this.arrayLikeCache = arr;
    return arr as ArrayLike<A>;
  }

  private arrayCache: Array<unknown> | undefined;

  array(): ReadonlyArray<A> {
    if (this.arrayCache) {
      return this.arrayCache as Array<A>;
    }
    const arr = Array<A>(this.length);
    this.copyToArray(0, arr);
    this.arrayCache = arr;
    return arr as Array<A>;
  }

  concat<B>(that: ConcImplementation<B>): ConcImplementation<A | B> {
    concrete(this);
    concrete(that);
    if (this._tag === ConcTag.Empty) {
      return that;
    }
    if (that._tag === ConcTag.Empty) {
      return this;
    }
    if (this._tag === ConcTag.AppendN) {
      const conc = fromArray(this.buffer as Array<A>).take(this.bufferUsed);
      return this.start.concat(conc).concat(that);
    }
    if (that._tag === ConcTag.PrependN) {
      const conc = fromArray(that.bufferUsed === 0 ? [] : (that.buffer as B[]).slice(-that.bufferUsed));
      return this.concat(conc).concat(that.end);
    }
    const diff = that.concatDepth - this.concatDepth;
    if (Math.abs(diff) <= 1) {
      return new Concat<A | B>(this, that);
    } else if (diff < -1) {
      if (this.left.concatDepth >= this.right.concatDepth) {
        const nr = this.right.concat(that);
        return new Concat(this.left, nr);
      } else {
        concrete(this.right);
        const nrr = this.right.right.concat(that);
        if (nrr.concatDepth === this.concatDepth - 3) {
          const nr = new Concat(this.right.left, nrr);
          return new Concat(this.left, nr);
        } else {
          const nl = new Concat(this.left, this.right.left);
          return new Concat(nl, nrr);
        }
      }
    } else {
      if (that.right.concatDepth >= that.left.concatDepth) {
        const nl = this.concat(that.left);
        return new Concat(nl, that.right);
      } else {
        concrete(that.left);
        const nll = this.concat(that.left.left);
        if (nll.concatDepth === that.concatDepth - 3) {
          const nl = new Concat(nll, that.left.right);
          return new Concat(nl, that.right);
        } else {
          const nr = new Concat(that.left.right, that.right);
          return new Concat(nll, nr);
        }
      }
    }
  }
  take(n: number): ConcImplementation<A> {
    if (n <= 0) {
      return _Empty;
    } else if (n >= this.length) {
      return this;
    } else {
      concrete(this);
      switch (this._tag) {
        case ConcTag.Empty:
          return _Empty;
        case ConcTag.Slice:
          return n >= this.l ? this : new Slice(this.conc, this.offset, n);
        case ConcTag.Singleton:
          return this;
        default:
          return new Slice(this, 0, n);
      }
    }
  }
  append<A1>(a: A1): ConcImplementation<A | A1> {
    const binary = this.binary && isByte(a);
    const buffer = binary ? alloc(BUFFER_SIZE) : Array<A | A1>(BUFFER_SIZE);
    buffer[0]    = a;
    return new AppendN<A | A1>(this as ConcImplementation<A | A1>, buffer, 1, binary, new AtomicReference(1));
  }
  prepend<A1>(a: A1): ConcImplementation<A | A1> {
    const binary            = this.binary && isByte(a);
    const buffer            = binary ? alloc(BUFFER_SIZE) : Array<A | A1>(BUFFER_SIZE);
    buffer[BUFFER_SIZE - 1] = a;
    return new PrependN<A | A1>(this as ConcImplementation<A | A1>, buffer, 1, binary, new AtomicReference(1));
  }

  update<A1>(index: number, a1: A1): ConcImplementation<A | A1> {
    if (!Number.isInteger(index) || index < 0 || index >= this.length) {
      throw new IndexOutOfBoundsError(`Conc.update access to ${index}`);
    }
    const binary        = this.binary && isByte(a1);
    const bufferIndices = Array<number>(UPDATE_BUFFER_SIZE);
    const bufferValues  = binary ? alloc(UPDATE_BUFFER_SIZE) : Array<any>(UPDATE_BUFFER_SIZE);
    bufferIndices[0]    = index;
    bufferValues[0]     = a1;
    return new Update(this, bufferIndices, bufferValues, 1, binary, new AtomicReference(1));
  }

  /**
   * Materializes a Conc into a Conc backed by an array. This method can
   * improve the performance of bulk operations.
   */
  materialize(): ConcImplementation<A> {
    concrete(this);
    switch (this._tag) {
      case ConcTag.Empty:
        return this;
      case ConcTag.Chunk:
        return this;
      default:
        return fromArray(this.arrayLike());
    }
  }
}

const alloc = typeof Buffer !== "undefined" ? Buffer.alloc : (n: number) => new Uint8Array(n);

const typedArrayToStringTag = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag,
)?.get;

function isUint8Array(u: unknown): u is Uint8Array {
  return u instanceof Uint8Array || (ArrayBuffer.isView(u) && typedArrayToStringTag?.call(u) === "Uint8Array");
}

function concatBalanced<A>(parts: ReadonlyArray<ConcImplementation<A>>): ConcImplementation<A> {
  if (parts.length === 0) {
    return _Empty;
  }
  if (parts.length === 1) {
    return parts[0]!;
  }
  const mid = parts.length >>> 1;
  return concatBalanced(parts.slice(0, mid)).concat(concatBalanced(parts.slice(mid)));
}

function sliceConc<A>(node: ConcImplementation<A>, offset: number, len: number): ConcImplementation<A> {
  if (len <= 0) {
    return _Empty;
  }
  if (offset === 0 && len === node.length) {
    return node;
  }
  concrete(node);
  switch (node._tag) {
    case ConcTag.Slice:
      return sliceConc(node.conc, node.offset + offset, len);
    case ConcTag.Concat: {
      const leftLen = node.left.length;
      if (offset + len <= leftLen) {
        return sliceConc(node.left, offset, len);
      }
      if (offset >= leftLen) {
        return sliceConc(node.right, offset - leftLen, len);
      }
      const firstLen = leftLen - offset;
      return sliceConc(node.left, offset, firstLen).concat(sliceConc(node.right, 0, len - firstLen));
    }
    default:
      return new Slice(node, offset, len);
  }
}

const COMPACT_CONCAT_DEPTH_THRESHOLD = MAX_CONC_DEPTH >>> 1;

function compactOversized<A>(
  node: ConcImplementation<A>,
  memo: Map<ConcImplementation<A>, ConcImplementation<A>>,
): ConcImplementation<A> {
  const cached = memo.get(node);
  if (cached !== undefined) {
    return cached;
  }

  const prefixes: Array<ConcImplementation<A>> = [];
  const suffixes: Array<ConcImplementation<A>> = [];
  const overrides                = new Map<number, A>();
  let cur: ConcImplementation<A> = node;
  let winOffset                  = 0;
  let winLen                     = node.length;
  let globalBase                 = 0;

  while (winLen > 0) {
    concrete(cur);
    switch (cur._tag) {
      case ConcTag.Slice:
        winOffset += cur.offset;
        cur        = cur.conc;
        break;
      case ConcTag.Update: {
        const winEnd = winOffset + winLen;
        for (let j = cur.used - 1; j >= 0; j--) {
          const idx = cur.bufferIndices[j]!;
          if (idx >= winOffset && idx < winEnd) {
            const gIdx = globalBase + (idx - winOffset);
            if (!overrides.has(gIdx)) {
              overrides.set(gIdx, cur.bufferValues[j]);
            }
          }
        }
        cur = cur.conc;
        break;
      }
      case ConcTag.PrependN: {
        const bufEnd = Math.min(winOffset + winLen, cur.bufferUsed);
        if (winOffset < bufEnd) {
          const count     = bufEnd - winOffset;
          const physStart = BUFFER_SIZE - cur.bufferUsed + winOffset;
          const slice     = isUint8Array(cur.buffer)
            ? cur.buffer.subarray(physStart, physStart + count)
            : cur.buffer.slice(physStart, physStart + count);
          prefixes.push(fromArray(slice as ArrayLike<A>));
          globalBase += count;
          winLen     -= count;
          winOffset   = 0;
        } else {
          winOffset -= cur.bufferUsed;
        }
        cur = cur.end;
        break;
      }
      case ConcTag.AppendN: {
        const startLen = cur.start.length;
        const bufStart = Math.max(0, winOffset - startLen);
        const bufEnd   = winOffset + winLen - startLen;
        if (bufStart < bufEnd) {
          const count = bufEnd - bufStart;
          const slice = isUint8Array(cur.buffer)
            ? cur.buffer.subarray(bufStart, bufEnd)
            : cur.buffer.slice(bufStart, bufEnd);
          suffixes.push(fromArray(slice as ArrayLike<A>));
          winLen -= count;
        }
        cur = cur.start;
        break;
      }
      default:
        break;
    }
    concrete(cur);
    if (
      cur._tag !== ConcTag.Slice &&
      cur._tag !== ConcTag.Update &&
      cur._tag !== ConcTag.PrependN &&
      cur._tag !== ConcTag.AppendN
    ) {
      break;
    }
  }

  if (winLen > 0) {
    concrete(cur);
    if (cur._tag === ConcTag.Concat && cur.depth >= COMPACT_CONCAT_DEPTH_THRESHOLD) {
      const left  = cur.left.depth >= COMPACT_CONCAT_DEPTH_THRESHOLD ? compactOversized(cur.left, memo) : cur.left;
      const right = cur.right.depth >= COMPACT_CONCAT_DEPTH_THRESHOLD ? compactOversized(cur.right, memo) : cur.right;
      cur         = left.concat(right);
    }
  }

  const pieces: Array<ConcImplementation<A>> = [...prefixes];
  if (winLen > 0) {
    pieces.push(sliceConc(cur, winOffset, winLen));
  }
  for (let i = suffixes.length - 1; i >= 0; i--) {
    pieces.push(suffixes[i]!);
  }
  const base = concatBalanced(pieces);

  if (overrides.size === 0) {
    memo.set(node, base);
    return base;
  }

  const sortedOverrides                     = Array.from(overrides.entries()).sort((a, b) => a[0] - b[0]);
  const parts: Array<ConcImplementation<A>> = [];
  let pos = 0;
  let k   = 0;
  while (k < sortedOverrides.length) {
    const startIdx = sortedOverrides[k]![0];
    if (startIdx > pos) {
      parts.push(sliceConc(base, pos, startIdx - pos));
    }
    const run: Array<A> = [sortedOverrides[k]![1]];
    let endIdx          = startIdx + 1;
    k++;
    while (k < sortedOverrides.length && sortedOverrides[k]![0] === endIdx) {
      run.push(sortedOverrides[k]![1]);
      endIdx++;
      k++;
    }
    parts.push(fromArray(run));
    pos = endIdx;
  }
  if (pos < node.length) {
    parts.push(sliceConc(base, pos, node.length - pos));
  }

  const result = concatBalanced(parts);
  memo.set(node, result);
  return result;
}

function reduceDepth<A>(node: ConcImplementation<A>): ConcImplementation<A> {
  return compactOversized(node, new Map());
}

export class Empty<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.Empty;
  length        = 0;
  depth         = 0;
  left          = this;
  right         = this;
  binary        = false;
  get(index: number): A {
    throw new ArrayIndexOutOfBoundsError(`Conc.get access to ${index}`);
  }
  forEach<B>(_: number, __: (i: number, a: never) => B): void {
    return;
  }
  copyToArray(_: number, __: Array<A> | Uint8Array): void {
    return;
  }
  [Symbol.iterator](): Iterator<A> {
    return {
      next: () => {
        return {
          value: null,
          done: true,
        };
      },
    };
  }
  arrayIterator(): Iterator<Array<A>> {
    return {
      next: () => ({
        value: undefined,
        done: true,
      }),
    };
  }
  reverseArrayIterator(): Iterator<Array<A>> {
    return {
      next: () => ({
        value: undefined,
        done: true,
      }),
    };
  }
}

export const _Empty = new Empty<never>();

export class Concat<A> extends ConcImplementation<A> {
  declare _A: () => A;
  readonly _tag = ConcTag.Concat;

  readonly length: number;
  readonly depth: number;
  readonly concatDepth: number;
  readonly binary: boolean;

  constructor(
    readonly left: ConcImplementation<A>,
    readonly right: ConcImplementation<A>,
  ) {
    super();
    this.length      = this.left.length + this.right.length;
    this.depth       = 1 + Math.max(this.left.depth, this.right.depth);
    this.concatDepth = 1 + Math.max(this.left.concatDepth, this.right.concatDepth);
    this.binary      = this.left.binary && this.right.binary;
  }
  get(n: number): A {
    return n < this.left.length ? this.left.get(n) : this.right.get(n - this.left.length);
  }
  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    this.left.forEach(startIndex, f);
    this.right.forEach(startIndex + this.left.length, f);
  }
  copyToArray(n: number, dest: Array<A> | Uint8Array): void {
    this.left.copyToArray(n, dest);
    this.right.copyToArray(n + this.left.length, dest);
  }
  [Symbol.iterator](): Iterator<A> {
    return this.left.toIterable.concat(this.right)[Symbol.iterator]();
  }
  arrayIterator(): Iterator<ArrayLike<A>> {
    return Iterable.make(() => this.left.arrayIterator())
      .concat(Iterable.make(() => this.right.arrayIterator()))
      [Symbol.iterator]();
  }
  reverseArrayIterator(): Iterator<ArrayLike<A>> {
    return Iterable.make(() => this.right.reverseArrayIterator())
      .concat(Iterable.make(() => this.left.reverseArrayIterator()))
      [Symbol.iterator]();
  }
}

class AppendN<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.AppendN;

  readonly length: number;
  readonly depth: number;

  left  = _Empty;
  right = _Empty;

  constructor(
    readonly start: ConcImplementation<A>,
    readonly buffer: Array<unknown> | Uint8Array,
    readonly bufferUsed: number,
    readonly binary: boolean,
    readonly bufferUsedRef: AtomicReference<number>,
  ) {
    super();
    if (this.start.depth >= MAX_CONC_DEPTH) {
      this.start = reduceDepth(this.start);
    }
    this.length = this.start.length + this.bufferUsed;
    this.depth  = this.start.depth + 1;
  }

  [Symbol.iterator](): Iterator<A> {
    return this.start.toIterable
      .concat((<ArrayLike<A>>this.buffer).toIterable.take(this.bufferUsed))
      [Symbol.iterator]();
  }

  append<A1>(a: A1): ConcImplementation<A | A1> {
    const binary = this.binary && isByte(a);
    if (this.bufferUsed < this.buffer.length) {
      if (this.binary && !binary) {
        const buffer = Array(BUFFER_SIZE);
        for (let i = 0; i < this.bufferUsed; i++) {
          buffer[i] = this.buffer[i];
        }
        buffer[this.bufferUsed] = a;
        return new AppendN<A | A1>(
          this.start as ConcImplementation<A | A1>,
          buffer,
          this.bufferUsed + 1,
          false,
          new AtomicReference(this.bufferUsed + 1),
        );
      }
      if (this.bufferUsedRef.compareAndSet(this.bufferUsed, this.bufferUsed + 1)) {
        this.buffer[this.bufferUsed] = a;
        return new AppendN<A | A1>(
          this.start as ConcImplementation<A | A1>,
          this.buffer,
          this.bufferUsed + 1,
          binary,
          this.bufferUsedRef,
        );
      }
    }
    const buffer = binary ? alloc(BUFFER_SIZE) : Array(BUFFER_SIZE);
    buffer[0]    = a;
    const conc   = fromArray(
      isUint8Array(this.buffer) ? this.buffer.subarray(0, this.bufferUsed) : this.buffer.slice(0, this.bufferUsed),
    ) as ConcImplementation<A>;
    return new AppendN<A | A1>(
      this.start.concat(conc) as ConcImplementation<A | A1>,
      buffer,
      1,
      binary,
      new AtomicReference(1),
    );
  }

  get(n: number): A {
    if (n < this.start.length) {
      return this.start.get(n);
    } else {
      return this.buffer[n - this.start.length] as A;
    }
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array): void {
    this.start.copyToArray(n, dest);
    copyArray(this.buffer as ArrayLike<A>, 0, dest, this.start.length + n, this.bufferUsed);
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    this.start.forEach(startIndex, f);
    for (let i = 0; i < this.bufferUsed; i++) {
      f(startIndex + this.start.length + i, this.buffer[i] as A);
    }
  }
}

export class PrependN<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.PrependN;

  length: number;
  depth: number;
  left  = _Empty;
  right = _Empty;

  constructor(
    readonly end: ConcImplementation<A>,
    readonly buffer: Array<unknown> | Uint8Array,
    readonly bufferUsed: number,
    readonly binary: boolean,
    readonly bufferUsedRef: AtomicReference<number>,
  ) {
    super();
    if (this.end.depth >= MAX_CONC_DEPTH) {
      this.end = reduceDepth(this.end);
    }
    this.depth  = this.end.depth + 1;
    this.length = this.end.length + this.bufferUsed;
  }

  [Symbol.iterator](): Iterator<A> {
    return (<ArrayLike<A>>this.buffer.slice(BUFFER_SIZE - this.bufferUsed, this.buffer.length)).toIterable
      .concat(this.end)
      [Symbol.iterator]();
  }

  prepend<A1>(a: A1): ConcImplementation<A | A1> {
    const binary = this.binary && isByte(a);
    if (this.bufferUsed < this.buffer.length) {
      if (this.binary && !binary) {
        const buffer = Array(BUFFER_SIZE);
        for (let i = BUFFER_SIZE - this.bufferUsed; i < BUFFER_SIZE; i++) {
          buffer[i] = this.buffer[i];
        }
        buffer[BUFFER_SIZE - this.bufferUsed - 1] = a;
        return new PrependN<A | A1>(
          this.end as ConcImplementation<A | A1>,
          buffer,
          this.bufferUsed + 1,
          false,
          new AtomicReference(this.bufferUsed + 1),
        );
      }
      if (this.bufferUsedRef.compareAndSet(this.bufferUsed, this.bufferUsed + 1)) {
        this.buffer[BUFFER_SIZE - this.bufferUsed - 1] = a;
        return new PrependN<A | A1>(
          this.end as ConcImplementation<A | A1>,
          this.buffer,
          this.bufferUsed + 1,
          binary,
          this.bufferUsedRef,
        );
      }
    }
    const buffer            = binary ? alloc(BUFFER_SIZE) : Array(BUFFER_SIZE);
    buffer[BUFFER_SIZE - 1] = a;
    const conc              = fromArray(
      isUint8Array(this.buffer)
        ? this.buffer.subarray(this.buffer.length - this.bufferUsed)
        : this.buffer.slice(this.buffer.length - this.bufferUsed),
    ) as ConcImplementation<A>;
    return new PrependN<A | A1>(
      conc.concat(this.end) as ConcImplementation<A | A1>,
      buffer,
      1,
      binary,
      new AtomicReference(1),
    );
  }

  get(n: number): A {
    return n < this.bufferUsed
      ? (this.buffer[BUFFER_SIZE - this.bufferUsed + n] as A)
      : this.end.get(n - this.bufferUsed);
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array) {
    const length = Math.min(this.bufferUsed, Math.max(dest.length - n, 0));
    copyArray(this.buffer, BUFFER_SIZE - this.bufferUsed, dest, n, length);
    this.end.copyToArray(n + length, dest);
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    for (let i = BUFFER_SIZE - this.bufferUsed, j = 0; i < BUFFER_SIZE; i++, j++) {
      f(startIndex + j, this.buffer[i] as A);
    }
    this.end.forEach(startIndex + this.bufferUsed, f);
  }
}

class Update<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.Update;

  length: number;
  depth: number;
  left  = _Empty;
  right = _Empty;

  constructor(
    readonly conc: ConcImplementation<A>,
    readonly bufferIndices: Array<number>,
    readonly bufferValues: Array<any> | Uint8Array,
    readonly used: number,
    readonly binary: boolean,
    readonly usedRef: AtomicReference<number>,
  ) {
    super();
    if (this.conc.depth >= MAX_CONC_DEPTH) {
      this.conc = reduceDepth(this.conc);
    }
    this.depth  = this.conc.depth + 1;
    this.length = this.conc.length;
  }

  get(n: number): A {
    for (let j = this.used - 1; j >= 0; j--) {
      if (this.bufferIndices[j] === n) {
        return this.bufferValues[j];
      }
    }
    return this.conc.get(n);
  }

  update<A1>(i: number, a: A1): ConcImplementation<A | A1> {
    if (!Number.isInteger(i) || i < 0 || i >= this.length) {
      throw new IndexOutOfBoundsError(`Conc.update access to ${i}`);
    }
    const binary = this.binary && isByte(a);
    if (this.used < UPDATE_BUFFER_SIZE) {
      if (!(this.binary && !binary) && this.usedRef.compareAndSet(this.used, this.used + 1)) {
        this.bufferIndices[this.used] = i;
        this.bufferValues[this.used]  = a;
        return new Update(this.conc, this.bufferIndices, this.bufferValues, this.used + 1, binary, this.usedRef);
      }
      const bufferIndices = Array<number>(UPDATE_BUFFER_SIZE);
      const bufferValues  = binary ? alloc(UPDATE_BUFFER_SIZE) : Array<any>(UPDATE_BUFFER_SIZE);
      for (let j = 0; j < this.used; j++) {
        bufferIndices[j] = this.bufferIndices[j]!;
        bufferValues[j]  = this.bufferValues[j]!;
      }
      bufferIndices[this.used] = i;
      bufferValues[this.used]  = a;
      return new Update(
        this.conc,
        bufferIndices,
        bufferValues,
        this.used + 1,
        binary,
        new AtomicReference(this.used + 1),
      );
    } else {
      if (this.length > MAX_ARRAY_LENGTH) {
        throw new RangeError(`Conc.update cannot materialize collection of length ${this.length}`);
      }
      const bufferIndices = Array<number>(UPDATE_BUFFER_SIZE);
      const bufferValues  = binary ? alloc(UPDATE_BUFFER_SIZE) : Array<any>(UPDATE_BUFFER_SIZE);
      bufferIndices[0]    = i;
      bufferValues[0]     = a;
      return new Update(this.materialize(), bufferIndices, bufferValues, 1, binary, new AtomicReference(1));
    }
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array): void {
    this.conc.copyToArray(n, dest);
    for (let i = 0; i < this.used; i++) {
      const index     = this.bufferIndices[i]!;
      const value     = this.bufferValues[i]!;
      dest[n + index] = value;
    }
  }
}

export class Singleton<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.Singleton;
  length        = 1;
  depth         = 0;
  left          = _Empty;
  right         = _Empty;
  binary: boolean;

  constructor(readonly value: A) {
    super();
    this.binary = isByte(this.value);
  }

  get(n: number): A {
    if (n === 0) {
      return this.value;
    }
    throw new ArrayIndexOutOfBoundsError(`Chunk.get access to ${n}`);
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    f(startIndex, this.value);
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array) {
    dest[n] = this.value;
  }

  [Symbol.iterator]() {
    return Iterable.single(this.value)[Symbol.iterator]();
  }

  arrayIterator() {
    return Iterable.single([this.value])[Symbol.iterator]();
  }

  reverseArrayIterator = this.arrayIterator;
}

export class Slice<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.Slice;

  length: number;
  binary: boolean;
  depth: number;
  left  = _Empty;
  right = _Empty;

  constructor(
    readonly conc: ConcImplementation<A>,
    readonly offset: number,
    readonly l: number,
  ) {
    super();
    if (this.conc.depth >= MAX_CONC_DEPTH) {
      this.conc = reduceDepth(this.conc);
    }
    this.depth  = this.conc.depth + 1;
    this.binary = this.conc.binary;
    this.length = this.l;
  }

  get(n: number): A {
    return this.conc.get(this.offset + n);
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    let i = 0;
    while (i < this.length) {
      f(startIndex + i, this.get(i));
      i++;
    }
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array) {
    let i = 0;
    let j = n;
    while (i < this.length) {
      dest[j] = this.get(i);
      i++;
      j++;
    }
  }
}

export class Chunk<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.Chunk;

  length: number;
  depth  = 0;
  left   = _Empty;
  right  = _Empty;
  binary = false;

  constructor(readonly _array: ReadonlyArray<A>) {
    super();
    this.length = this._array.length;
  }

  get(n: number): A {
    if (n >= this.length || n < 0) {
      throw new ArrayIndexOutOfBoundsError(`Conc.get access to ${n}`);
    }
    return this._array[n]!;
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    for (let i = 0; i < this.length; i++) {
      f(startIndex + i, this._array[i]!);
    }
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array): void {
    copyArray(this._array, 0, dest, n, this.length);
  }

  [Symbol.iterator](): Iterator<A> {
    return this._array[Symbol.iterator]();
  }

  arrayIterator() {
    return Iterable.single(this._array)[Symbol.iterator]();
  }

  reverseArrayIterator = this.arrayIterator;
}

export class ByteChunk<A> extends ConcImplementation<A> {
  readonly _tag = ConcTag.ByteChunk;

  length: number;
  depth  = 0;
  left   = _Empty;
  right  = _Empty;
  binary = true;

  constructor(readonly _array: Uint8Array) {
    super();
    this.length = this._array.length;
  }

  get(n: number): A {
    if (n >= this.length || n < 0) {
      throw new ArrayIndexOutOfBoundsError(`Conc.get access to ${n}`);
    }
    return unsafeCoerce(this._array[n]);
  }

  forEach<B>(startIndex: number, f: (i: number, a: A) => B): void {
    for (let i = 0; i < this.length; i++) {
      f(startIndex + i, unsafeCoerce(this._array[i]));
    }
  }

  [Symbol.iterator](): Iterator<A> {
    return unsafeCoerce(this._array[Symbol.iterator]());
  }

  copyToArray(n: number, dest: Array<A> | Uint8Array): void {
    copyArray(this._array, 0, unsafeCoerce(dest), n, this.length);
  }

  arrayIterator(): Iterator<Array<A>> {
    return unsafeCoerce(Iterable.single(this._array)[Symbol.iterator]());
  }

  reverseArrayIterator(): Iterator<Array<A>> {
    return unsafeCoerce(this.arrayIterator());
  }
}

/**
 * @@ macro remove
 */
export function concrete<A>(
  _: Conc<A>,
): asserts _ is
  Empty<A> | Singleton<A> | Concat<A> | AppendN<A> | PrependN<A> | Update<A> | Slice<A> | Chunk<A> | ByteChunk<A> {
  //
}

function copyArray<A>(
  source: ArrayLike<A>,
  sourcePos: number,
  dest: Array<A> | Uint8Array,
  destPos: number,
  length: number,
): void {
  const j = Math.min(source.length, sourcePos + length);
  for (let i = sourcePos; i < j; i++) {
    dest[destPos + i - sourcePos] = source[i]!;
  }
}

/**
 * @@ static fncts.ConcOps fromArray
 */
export function fromArray<A>(array: ArrayLike<A>): ConcImplementation<A> {
  if (array.length === 0) {
    return _Empty;
  } else {
    return isUint8Array(array) ? (new ByteChunk(array) as any) : new Chunk(Array.from(array));
  }
}

/**
 * @@ static fncts.ConcOps is
 */
export function isConc<A>(u: Iterable<A>): u is Conc<A>;
export function isConc(u: unknown): u is Conc<unknown>;
export function isConc(u: unknown): u is Conc<unknown> {
  return hasInheritedTypeId(u, ConcTypeId);
}

/**
 * @@ fluent fncts.Conc corresponds
 */
export function corresponds<A, B>(self: Conc<A>, bs: Conc<B>, f: (a: A, b: B) => boolean): boolean {
  if (self.length !== bs.length) {
    return false;
  }
  concrete(self);
  concrete(bs);
  const leftIterator                  = self.arrayIterator();
  const rightIterator                 = bs.arrayIterator();
  let left: ArrayLike<A> | undefined  = undefined;
  let right: ArrayLike<B> | undefined = undefined;
  let leftLength  = 0;
  let rightLength = 0;
  let i           = 0;
  let j           = 0;
  let equal       = true;
  let done        = false;
  let leftNext;
  let rightNext;
  while (equal && !done) {
    if (i < leftLength && j < rightLength) {
      const a = left![i]!;
      const b = right![j]!;
      if (!f(a, b)) {
        equal = false;
      }
      i++;
      j++;
    } else if (i === leftLength && !(leftNext = leftIterator.next()).done) {
      left       = leftNext.value;
      leftLength = left.length;
      i          = 0;
    } else if (j === rightLength && !(rightNext = rightIterator.next()).done) {
      right       = rightNext.value;
      rightLength = right.length;
      j           = 0;
    } else if (i === leftLength && j === rightLength) {
      done = true;
    } else {
      equal = false;
    }
  }
  return equal;
}

/**
 * @@ getter fncts.Conc toArray
 */
export function toArray<A>(conc: Conc<A>): ReadonlyArray<A> {
  concrete(conc);
  return conc.array();
}
