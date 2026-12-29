import type {} from "@fncts/test/global";

import { strictEqualTo } from "@fncts/test/control/Assertion";
import { it, suite } from "@fncts/test/vitest";
import { afterAll, expect } from "vitest";

function makeDeferred<A>() {
  let resolve!: (value: A) => void;

  const promise = new Promise<A>((r) => {
    resolve = r;
  });

  return { promise, resolve };
}

suite("isolated conditional selection", () => {
  let skippedRuns = 0;
  let ranCount    = 0;

  it.skipIf(true)("plain skipIf true", () => {
    skippedRuns += 1;
  });
  it.skipIf(false)("plain skipIf false", () => {
    ranCount += 1;
  });
  it.runIf(false)("plain runIf false", () => {
    skippedRuns += 1;
  });
  it.runIf(true)("plain runIf true", () => {
    ranCount += 1;
  });

  it.io.skipIf(true)("io skipIf true", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.skipIf(false)("io skipIf false", () => {
    ranCount += 1;
    return IO.succeed(1).assertIO(strictEqualTo(1));
  });
  it.io.runIf(false)("io runIf false", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.runIf(true)("io runIf true", () => {
    ranCount += 1;
    return IO.succeed(1).assertIO(strictEqualTo(1));
  });

  it.io.scoped.skipIf(true)("scoped skipIf true", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.scoped.skipIf(false)("scoped skipIf false", () => {
    ranCount += 1;
    return IO.succeed(1).assertIO(strictEqualTo(1));
  });
  it.io.scoped.runIf(false)("scoped runIf false", () => {
    skippedRuns += 1;
    return IO.succeed(1).assertIO(strictEqualTo(2));
  });
  it.io.scoped.runIf(true)("scoped runIf true", () => {
    ranCount += 1;
    return IO.succeed(1).assertIO(strictEqualTo(1));
  });

  afterAll(() => {
    expect(skippedRuns).toBe(0);
    expect(ranCount).toBe(6);
  });
});

suite("isolated scheduling overlap and sequentiality", () => {
  const firstEntered  = makeDeferred<void>();
  const secondEntered = makeDeferred<void>();
  const bothEntered   = Promise.all([firstEntered.promise, secondEntered.promise]);

  it.sequential.concurrent("concurrent task A overlaps", { concurrent: false }, async () => {
    firstEntered.resolve();
    await bothEntered;
  });

  it.sequential.concurrent("concurrent task B overlaps", { concurrent: false }, async () => {
    secondEntered.resolve();
    await bothEntered;
  });

  let active    = 0;
  let maxActive = 0;

  it.concurrent.sequential("sequential task A", { concurrent: true }, async () => {
    active   += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
  });

  it.concurrent.sequential("sequential task B", { concurrent: true }, async () => {
    active   += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
  });

  it("plain options concurrent false runs sequentially", { concurrent: false }, async () => {
    active   += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
  });

  let tableActive    = 0;
  let tableMaxActive = 0;

  it.concurrent.sequential.each([1, 2])("table seq each %i", { concurrent: true }, async () => {
    tableActive   += 1;
    tableMaxActive = Math.max(tableMaxActive, tableActive);
    await new Promise((r) => setTimeout(r, 15));
    tableActive -= 1;
  });
  it.concurrent.sequential.for([3, 4])("table seq for %i", { concurrent: true }, async () => {
    tableActive   += 1;
    tableMaxActive = Math.max(tableMaxActive, tableActive);
    await new Promise((r) => setTimeout(r, 15));
    tableActive -= 1;
  });

  const tableFirst  = makeDeferred<void>();
  const tableSecond = makeDeferred<void>();
  const tableBoth   = Promise.all([tableFirst.promise, tableSecond.promise]);
  it.sequential.concurrent.each([1, 2])("table conc each %i", { concurrent: false }, async (n) => {
    if (n === 1) {
      tableFirst.resolve();
    } else {
      tableSecond.resolve();
    }
    await tableBoth;
  });

  afterAll(() => {
    expect(maxActive).toBe(1);
    expect(tableMaxActive).toBe(1);
  });
});
