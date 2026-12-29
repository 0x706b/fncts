import { alloc, ArrayDeque, DEFAULT_INITIAL_SIZE } from "@fncts/base/collection/mutable/ArrayDeque";

/**
 * @@ type fncts.MutableQueue
 * @@ companion fncts.MutableQueue
 */
export class Queue<A> extends ArrayDeque<A> {
  static empty<A>(initialSize = DEFAULT_INITIAL_SIZE): Queue<A> {
    return new Queue(new Array(alloc(initialSize)), 0, 0);
  }
  enqueue(elem: A): this {
    return this.addOne(elem);
  }
  dequeue(): A {
    return this.removeHead();
  }
}
