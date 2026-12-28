/**
 * @@ getter fncts.Number milliseconds
 * @@ static fncts.DurationOps milliseconds
 */
export function milliseconds(self: number): Duration {
  return new Duration(Math.round(self));
}

/**
 * @@ getter fncts.Number seconds
 * @@ static fncts.DurationOps seconds
 */
export function seconds(self: number): Duration {
  return new Duration(Math.round(self * 1000));
}

/**
 * @@ getter fncts.Number minutes
 * @@ static fncts.DurationOps minutes
 */
export function minutes(self: number): Duration {
  return new Duration(Math.round(self * 60000));
}

/**
 * @@ getter fncts.Number hours
 * @@ static fncts.DurationOps hours
 */
export function hours(self: number): Duration {
  return new Duration(Math.round(self * 3600000));
}

/**
 * @@ getter fncts.Number days
 * @@ static fncts.DurationOps days
 */
export function days(self: number): Duration {
  return new Duration(Math.round(self * 86400000));
}

/**
 * @@ operator fncts.Duration *
 */
export function product(self: Duration, multiplicand: number): Duration {
  return new Duration(self.milliseconds * Math.round(multiplicand));
}

/**
 * @@ operator fncts.Duration +
 */
export function sum(self: Duration, that: Duration): Duration {
  return new Duration(self.milliseconds + that.milliseconds);
}

/**
 * @@ operator fncts.Duration -
 */
export function difference(self: Duration, that: Duration): Duration {
  return new Duration(self.milliseconds - that.milliseconds);
}

/**
 * @@ static fncts.DurationOps fromInterval
 */
export function fromInterval(start: number, end: number): Duration {
  return Duration.milliseconds(Math.round(end) - Math.round(start));
}

/**
 * @@ static fncts.DurationOps zero
 */
export const zero: Duration = (0).milliseconds;

/**
 * @@ fluent fncts.Duration lessThanOrEqualTo
 * @@ operator fncts.Duration <=
 */
export function lessThanOrEqualTo(self: Duration, that: Duration): boolean {
  return self.milliseconds <= that.milliseconds;
}

/**
 * @@ fluent fncts.Duration greaterThanOrEqualTo
 * @@ operator fncts.Duration >=
 */
export function greaterThanOrEqualTo(self: Duration, that: Duration): boolean {
  return self.milliseconds >= that.milliseconds;
}

/**
 * @@ fluent fncts.Duration lessThan
 * @@ operator fncts.Duration <
 */
export function lessThan(self: Duration, that: Duration): boolean {
  return self.milliseconds < that.milliseconds;
}

/**
 * @@ fluent fncts.Duration greaterThan
 * @@ operator fncts.Duration >
 */
export function greaterThan(self: Duration, that: Duration): boolean {
  return self.milliseconds > that.milliseconds;
}
