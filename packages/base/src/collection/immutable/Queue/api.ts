import { Queue } from "@fncts/base/collection/immutable/Queue/definition";

/**
 * @@ getter fncts.ImmutableQueue length
 */
export function length<A>(self: Queue<A>): number {
  return self._in.length + self._out.length;
}

/**
 * @@ getter fncts.ImmutableQueue unsafeHead
 */
export function unsafeHead<A>(self: Queue<A>): A {
  if (self._out.isNonEmpty()) {
    return self._out.unsafeHead;
  } else if (self._in.isNonEmpty()) {
    return self._in.unsafeLast;
  } else {
    throw new NoSuchElementError("unsafeHead on empty Queue");
  }
}

/**
 * @@ getter fncts.ImmutableQueue head
 */
export function head<A>(self: Queue<A>): Maybe<A> {
  return self.isEmpty ? Nothing() : Just(self.unsafeHead);
}

/**
 * @@ getter fncts.ImmutableQueue unsafeTail
 */
export function unsafeTail<A>(self: Queue<A>): Queue<A> {
  if (self._out.isNonEmpty()) {
    return new Queue(self._in, self._out.tail);
  } else if (self._in.isNonEmpty()) {
    return new Queue(List.empty(), self._in.reverse.unsafeTail);
  } else {
    throw new NoSuchElementError("tail on empty Queue");
  }
}

/**
 * @@ getter fncts.ImmutableQueue tail
 */
export function tail<A>(self: Queue<A>): Maybe<Queue<A>> {
  return self.isEmpty ? Nothing() : Just(self.unsafeTail);
}

/**
 * @@ fluent fncts.ImmutableQueue prepend
 */
export function prepend<A, B>(self: Queue<A>, elem: B): Queue<A | B> {
  return new Queue(self._in, self._out.prepend(elem));
}

/**
 * @@ fluent fncts.ImmutableQueue enqueue
 */
export function enqueue<A, B>(self: Queue<A>, elem: B): Queue<A | B> {
  return new Queue(self._in.prepend(elem), self._out);
}

/**
 * @@ getter fncts.ImmutableQueue unsafeDequeue
 */
export function unsafeDequeue<A>(self: Queue<A>): readonly [A, Queue<A>] {
  if (self._out.isEmpty() && self._in.isNonEmpty()) {
    const rev = self._in.reverse;
    return [rev.unsafeHead, new Queue(Nil(), rev.unsafeTail)];
  } else if (self._out.isNonEmpty()) {
    return [self._out.unsafeHead, new Queue(self._in, self._out.unsafeTail)];
  } else {
    throw new NoSuchElementError("unsafeDequeue on empty Queue");
  }
}

/**
 * @@ getter fncts.ImmutableQueue dequeue
 */
export function dequeue<A>(self: Queue<A>): Maybe<readonly [A, Queue<A>]> {
  if (self.isEmpty) {
    return Nothing();
  }
  return Just(self.unsafeDequeue);
}

/**
 * @@ fluent fncts.ImmutableQueue map
 */
export function map<A, B>(self: Queue<A>, f: (a: A) => B): Queue<B> {
  return new Queue(self._in.map(f), self._out.map(f));
}

/**
 * @@ fluent fncts.ImmutableQueue foldLeft
 */
export function foldLeft<A, B>(self: Queue<A>, b: B, f: (b: B, a: A) => B): B {
  let acc   = b;
  let these = self;
  while (!these.isEmpty) {
    acc   = f(acc, these.unsafeHead);
    these = these.unsafeTail;
  }
  return acc;
}

/**
 * @@ fluent fncts.ImmutableQueue some
 */
export function some<A>(self: Queue<A>, p: Predicate<A>): boolean {
  return self._in.some(p) || self._out.some(p);
}

/**
 * @@ fluent fncts.ImmutableQueue find
 */
export function find<A>(self: Queue<A>, p: Predicate<A>): Maybe<A> {
  let these = self;
  while (!these.isEmpty) {
    const head = these.unsafeHead;
    if (p(head)) {
      return Just(head);
    }
    these = these.unsafeTail;
  }
  return Nothing();
}

/**
 * @@ fluent fncts.ImmutableQueue filter
 */
export function filter<A>(self: Queue<A>, p: Predicate<A>): Queue<A> {
  return new Queue(self._in.filter(p), self._out.filter(p));
}

/**
 * @@ fluent fncts.ImmutableQueue count
 */
export function count<A>(self: Queue<A>, p: Predicate<A>): number {
  return self.foldLeft(0, (b, a) => (p(a) ? b + 1 : b));
}
