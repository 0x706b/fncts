import { DurationTypeId, isDuration } from "@fncts/base/data/Duration";

suite("Duration", () => {
  test("milliseconds", Duration.milliseconds(1).milliseconds.assert(strictEqualTo(1)));
  test("seconds", Duration.seconds(1).milliseconds.assert(strictEqualTo(1000)));
  test("minutes", Duration.minutes(1).milliseconds.assert(strictEqualTo(60000)));
  test("hours", Duration.hours(1).milliseconds.assert(strictEqualTo(3600000)));
  test("days", Duration.days(1).milliseconds.assert(strictEqualTo(86400000)));
  test("product", (Duration.milliseconds(100) * 2).milliseconds.assert(strictEqualTo(200)));
  test("sum", ((100).milliseconds + (50).milliseconds).milliseconds.assert(strictEqualTo(150)));
  test("difference", ((100).milliseconds - (50).milliseconds).milliseconds.assert(strictEqualTo(50)));
  test("fromInterval", Duration.fromInterval(500, 1000).milliseconds.assert(strictEqualTo(500)));
  test(
    "lessThanOrEqualTo",
    ((50).milliseconds <= (50).milliseconds).assert(isTrue) &&
      ((100).milliseconds <= (50).milliseconds).assert(isFalse) &&
      ((50).milliseconds <= (100).milliseconds).assert(isTrue),
  );
  test(
    "greaterThanOrEqualTo",
    ((50).milliseconds >= (50).milliseconds).assert(isTrue) &&
      ((100).milliseconds >= (50).milliseconds).assert(isTrue) &&
      ((50).milliseconds >= (100).milliseconds).assert(isFalse),
  );
  test(
    "lessThan",
    ((100).milliseconds < (50).milliseconds).assert(isFalse) && ((50).milliseconds < (100).milliseconds).assert(isTrue),
  );
  test(
    "greaterThan",
    ((100).milliseconds > (50).milliseconds).assert(isTrue) && ((50).milliseconds > (100).milliseconds).assert(isFalse),
  );

  suite("isDuration", () => {
    test("accepts genuine Duration and rejects spread, own, shadowed, wrong, and primitives", () => {
      const dur      = Duration.milliseconds(10);
      const shadowed = Duration.milliseconds(10);
      Object.defineProperty(shadowed, DurationTypeId, { value: DurationTypeId, configurable: true });
      const wrongInherited = Object.create({ [DurationTypeId]: Symbol.for("wrong") });

      return (
        isDuration(dur).assert(isTrue) &&
        isDuration({ ...dur }).assert(isFalse) &&
        isDuration({ [DurationTypeId]: DurationTypeId }).assert(isFalse) &&
        isDuration(shadowed).assert(isFalse) &&
        isDuration(Object.create({ [DurationTypeId]: DurationTypeId })).assert(isTrue) &&
        isDuration(wrongInherited).assert(isFalse) &&
        isDuration({}).assert(isFalse) &&
        isDuration(null).assert(isFalse) &&
        isDuration(undefined).assert(isFalse) &&
        isDuration(0).assert(isFalse) &&
        isDuration("dur").assert(isFalse) &&
        isDuration(true).assert(isFalse) &&
        isDuration(Symbol()).assert(isFalse)
      );
    });
  });
});
