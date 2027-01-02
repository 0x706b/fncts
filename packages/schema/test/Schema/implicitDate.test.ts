import { implicitDate } from "@fncts/schema/Schema/api";
import { assert } from "vitest";

import { expectDecodeSuccess } from "../utils.js";

suite("Schema implicitDate", () => {
  test("decodes a Date instance unchanged", () => {
    const date = new Date("2024-01-01T00:00:00.000Z");
    return expectDecodeSuccess(implicitDate, date, date);
  });

  test("decodes an ISO date string into a Date", () => {
    const result = implicitDate.decode("2024-01-01T00:00:00.000Z").match(
      () => {
        throw new Error("should succeed");
      },
      (a: Date) => a,
    );

    assert.isTrue(result instanceof Date);
    assert.equal(result.getTime(), new Date("2024-01-01T00:00:00.000Z").getTime());
  });

  test("decodes a numeric timestamp into a Date", () => {
    const timestamp = 1704067200000;
    const result    = implicitDate.decode(timestamp).match(
      () => {
        throw new Error("should succeed");
      },
      (a: Date) => a,
    );

    assert.isTrue(result instanceof Date);
    assert.equal(result.getTime(), timestamp);
  });

  test("fails decode when input is a plain object", () => {
    const result = implicitDate.decode({}).match(
      (e) => e,
      () => {
        throw new Error("should fail");
      },
    );

    return result._tag.assert(strictEqualTo(8));
  });
});
