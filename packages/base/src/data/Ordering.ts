export type Ordering = -1 | 0 | 1;

/**
 * @@ static fncts.OrderingOps LT
 */
export const LT = -1;

/**
 * @@ static fncts.OrderingOps EQ
 */
export const EQ = 0;

/**
 * @@ static fncts.OrderingOps GT
 */
export const GT = 1;

/**
 * @@ type fncts.OrderingOps
 */
export interface OrderingOps {}

export const Ordering: OrderingOps = {};

/**
 * @@ static fncts.OrderingOps sign
 */
export function sign(n: number): Ordering {
  return n <= -1 ? Ordering.LT : n >= 1 ? Ordering.GT : Ordering.EQ;
}

/**
 * @@ static fncts.OrderingOps invert
 */
export function invert(O: Ordering): Ordering {
  switch (O) {
    case Ordering.LT:
      return Ordering.GT;
    case Ordering.GT:
      return Ordering.LT;
    case Ordering.EQ:
      return Ordering.EQ;
  }
}
