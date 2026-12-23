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
 * @@ pipeable-operator fncts.Duration *
 */
export function product(multiplicand: number) {
  return (self: Duration): Duration => {
    return new Duration(self.milliseconds * Math.round(multiplicand));
  };
}

/**
 * @@ pipeable-operator fncts.Duration +
 */
export function sum(that: Duration) {
  return (self: Duration): Duration => {
    return new Duration(self.milliseconds + that.milliseconds);
  };
}

/**
 * @@ pipeable-operator fncts.Duration -
 */
export function difference(that: Duration) {
  return (self: Duration): Duration => {
    return new Duration(self.milliseconds - that.milliseconds);
  };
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
 * @@ pipeable-operator fncts.Duration <=
 */
export function lessThanOrEqualTo(that: Duration) {
  return (self: Duration): boolean => {
    return self.milliseconds <= that.milliseconds;
  };
}

/**
 * @@ fluent fncts.Duration greaterThanOrEqualTo
 * @@ pipeable-operator fncts.Duration >=
 */
export function greaterThanOrEqualTo(that: Duration) {
  return (self: Duration): boolean => {
    return self.milliseconds >= that.milliseconds;
  };
}

/**
 * @@ fluent fncts.Duration lessThan
 * @@ pipeable-operator fncts.Duration <
 */
export function lessThan(that: Duration) {
  return (self: Duration): boolean => {
    return self.milliseconds < that.milliseconds;
  };
}

/**
 * @@ fluent fncts.Duration greaterThan
 * @@ pipeable-operator fncts.Duration >
 */
export function greaterThan(that: Duration) {
  return (self: Duration): boolean => {
    return self.milliseconds > that.milliseconds;
  };
}
