import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";
import type {} from "@fncts/test/global";

import { HashMap } from "@fncts/base/collection/immutable/HashMap";
import { CompletedRequestMap } from "@fncts/query/CompletedRequestMap";
import { DataSource, DataSourceTypeId, isDataSource } from "@fncts/query/DataSource";
import { deepEqualTo, isFalse, isJust, isTrue, strictEqualTo } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

class RecordingDataSource extends DataSource<never, number> {
  readonly calls: Array<ReadonlyArray<ReadonlyArray<number>>> = [];

  constructor(readonly identifier: string) {
    super();
  }

  runAll(requests: Conc<Conc<number>>): IO<never, never, CompletedRequestMap> {
    this.calls.push(requests.toArray.map((batch) => batch.toArray));
    return IO.succeedNow(CompletedRequestMap.empty());
  }
}

suite("DataSource", () => {
  suite("batchN", () => {
    const invalidSizes = [0, -1, 0.5, NaN, Infinity, -Infinity];

    test.io.for(invalidSizes)(
      "halts with IllegalArgumentError for invalid size %s on non-empty and empty requests",
      (size) =>
        IO.gen(function* (_) {
          const source   = new RecordingDataSource("test");
          const batched  = source.batchN(size);
          const nonEmpty = Conc(Conc(1, 2, 3), Conc(4));
          const empty    = Conc.empty<Conc<number>>();

          let syncThrew = false;
          let io1: IO<never, never, CompletedRequestMap>;
          let io2: IO<never, never, CompletedRequestMap>;
          try {
            io1 = batched.runAll(nonEmpty);
            io2 = batched.runAll(empty);
          } catch {
            syncThrew = true;
            io1       = IO.succeedNow(CompletedRequestMap.empty());
            io2       = IO.succeedNow(CompletedRequestMap.empty());
          }

          const res1 = yield* _(io1.result);
          const res2 = yield* _(io2.result);

          const isIllegalArg1 =
            res1.isFailure() &&
            res1.cause.defects.head.isJust() &&
            res1.cause.defects.head.value instanceof IllegalArgumentError;
          const isIllegalArg2 =
            res2.isFailure() &&
            res2.cause.defects.head.isJust() &&
            res2.cause.defects.head.value instanceof IllegalArgumentError;

          return (
            syncThrew.assert(isFalse) &&
            isIllegalArg1.assert(isTrue) &&
            isIllegalArg2.assert(isTrue) &&
            source.calls.length.assert(strictEqualTo(0))
          );
        }),
    );

    test.io(
      "batches requests for valid integer and fractional sizes including empty requests",
      IO.gen(function* (_) {
        const sourceInt  = new RecordingDataSource("int");
        const sourceFrac = new RecordingDataSource("frac");
        const sourceEmp  = new RecordingDataSource("empty");

        const requests = Conc(Conc(1, 2, 3, 4, 5), Conc(6, 7));

        yield* _(sourceInt.batchN(2).runAll(requests));
        yield* _(sourceFrac.batchN(1.5).runAll(Conc(Conc(1, 2, 3))));
        yield* _(sourceEmp.batchN(2).runAll(Conc.empty()));

        return (
          sourceInt.calls.assert(deepEqualTo([[[1, 2], [3, 4], [5], [6, 7]]])) &&
          sourceFrac.calls.assert(deepEqualTo([[[1], [2], [3]]])) &&
          sourceEmp.calls.assert(deepEqualTo([[]]))
        );
      }),
    );

    test("supports identifier, hashing, equality, and HashMap key lookup", () => {
      const sourceA = new RecordingDataSource("users");
      const sourceB = new RecordingDataSource("users");
      const b1      = sourceA.batchN(2);
      const b2      = sourceB.batchN(2);
      const b3      = sourceA.batchN(3);

      const map = HashMap.empty<DataSource<never, number>, string>().set(b1, "batched-users");

      return (
        b1.identifier.assert(strictEqualTo("users.batchN(2)")) &&
        Hashable.unknown(b1).assert(strictEqualTo(Hashable.unknown(b2))) &&
        b1[Symbol.equals](b2).assert(isTrue) &&
        b1[Symbol.equals](b3).assert(isFalse) &&
        map.get(b2).assert(isJust(strictEqualTo("batched-users"))) &&
        map.get(b3).isNothing().assert(isTrue)
      );
    });
  });

  suite("isDataSource", () => {
    test("accepts genuine DataSource subclasses and rejects invalid inputs", () => {
      const source   = new RecordingDataSource("users");
      const batched  = source.batchN(2);
      const shadowed = new RecordingDataSource("users");
      Object.defineProperty(shadowed, DataSourceTypeId, { value: DataSourceTypeId, configurable: true });
      const wrongInherited = Object.create({ [DataSourceTypeId]: Symbol.for("wrong") });

      return (
        isDataSource(source).assert(isTrue) &&
        isDataSource(batched).assert(isTrue) &&
        isDataSource({ ...source }).assert(isFalse) &&
        isDataSource({ [DataSourceTypeId]: DataSourceTypeId }).assert(isFalse) &&
        isDataSource(shadowed).assert(isFalse) &&
        isDataSource(Object.create({ [DataSourceTypeId]: DataSourceTypeId })).assert(isTrue) &&
        isDataSource(wrongInherited).assert(isFalse) &&
        isDataSource({}).assert(isFalse) &&
        isDataSource(null).assert(isFalse) &&
        isDataSource(undefined).assert(isFalse) &&
        isDataSource(0).assert(isFalse) &&
        isDataSource("ds").assert(isFalse) &&
        isDataSource(true).assert(isFalse) &&
        isDataSource(Symbol()).assert(isFalse)
      );
    });
  });
});
