export function tableSizeFor(capacity: number) {
  return highestOneBit(Math.max(Math.min(capacity, 1 << 30) - 1, 4) * 2);
}

export class TableIterator<N extends { next: N | undefined }, A> implements Iterator<A> {
  private node: N | undefined;
  private i    = 0;
  private len: number;
  private done = false;
  constructor(
    private table: Array<N | undefined>,
    private extract: (nd: N) => A,
  ) {
    this.len = table.length;
  }

  next(): IteratorResult<A> {
    if (this.done) {
      return this.return();
    }
    if (this.node === undefined) {
      while (this.i < this.len) {
        const n = this.table[this.i];
        this.i += 1;
        if (n != null) {
          this.node = n;
          break;
        }
      }
      if (this.node === undefined) {
        return this.return();
      }
    }
    const value = this.extract(this.node);
    this.node   = this.node.next;
    return { done: false, value };
  }

  return(value?: unknown): IteratorReturnResult<unknown> {
    if (!this.done) {
      this.done = true;
    }
    return { done: true, value };
  }
}

export function highestOneBit(i: number) {
  i |= i >> 1;
  i |= i >> 2;
  i |= i >> 4;
  i |= i >> 8;
  i |= i >> 16;
  return i - (i >>> 1);
}

export function improveHash(originalHash: number): number {
  return originalHash ^ (originalHash >>> 16);
}

export function copyOfArray<A>(arr: Array<A>, length: number) {
  const out = new Array<A>(length);
  for (let i = 0; i < arr.length; i++) {
    out[i] = arr[i]!;
  }
  return out;
}
