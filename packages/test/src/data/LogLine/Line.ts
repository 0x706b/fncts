import { Fragment } from "./Fragment.js";
import { Message } from "./Message.js";

/**
 * @@ type fncts.test.data.Line
 * @@ companion fncts.test.data.LineOps
 */
export class Line {
  constructor(
    readonly fragments: Vector<Fragment> = Vector.empty(),
    readonly offset = 0,
  ) {}
}

/**
 * @@ static fncts.test.data.LineOps empty
 */
export const empty = Line();

/**
 * @@ static fncts.test.data.LineOps fromString
 */
export function fromString(text: string, offset = 0): Line {
  return Fragment(text).toLine.withOffset(offset);
}

/**
 * @@ static fncts.test.data.LineOps __call
 */
export function makeLine(fragments: Vector<Fragment> = Vector.empty(), offset = 0): Line {
  return new Line(fragments, offset);
}

/**
 * @@ operator fncts.test.data.Line +
 */
export function append(self: Line, that: Line): Line {
  return new Line(self.fragments.concat(that.fragments), self.offset);
}

/**
 * @@ operator fncts.test.data.Line |
 */
export function concat(self: Line, that: Line): Message {
  return new Message(Vector(self, that));
}

/**
 * @@ operator fncts.test.data.Line +
 */
export function appendTo(message: Message, self: Line): Message {
  return new Message(message.lines.append(self));
}

/**
 * @@ operator fncts.test.data.Line +
 */
export function prependTo(self: Line, message: Message): Message {
  return new Message(message.lines.prepend(self));
}

/**
 * @@ pipeable fncts.test.data.Line withOffset
 */
export function withOffset(shift: number) {
  return (self: Line): Line => {
    return new Line(self.fragments, self.offset + shift);
  };
}

/**
 * @@ getter fncts.test.data.Line toMessage
 */
export function toMessage(self: Line): Message {
  return new Message(Vector(self));
}

/**
 * @@ getter fncts.test.data.Line optimized
 */
export function optimized(self: Line): Line {
  const newFragments = self.fragments.foldRight(List.empty<Fragment>(), (curr, rest) => {
    if (rest.isNonEmpty()) {
      const next = rest.head;
      const fs   = rest.tail;
      if (curr.style === next.style) {
        return Cons(Fragment(curr.text + next.text), fs);
      } else {
        return Cons(curr, Cons(next, fs));
      }
    } else {
      return Cons(curr);
    }
  });
  return Line(Vector.from(newFragments), self.offset);
}
