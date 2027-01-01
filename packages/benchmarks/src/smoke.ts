import { defineCase } from "./runner.js";

function asyncValue(value: number): Promise<number> {
  return new Promise<number>((resolve) => {
    setImmediate(() => {
      resolve(value);
    });
  });
}

export const smokeCase = defineCase({
  name: "async-promise-boundary",
  params: {
    boundaries: 1,
    expected: 42,
  },
  run() {
    return asyncValue(42);
  },
  check(result) {
    if (result !== 42) {
      throw new Error(`Expected smoke result 42, received ${String(result)}`);
    }
  },
});

export const smokeFailCase = defineCase({
  name: "async-promise-boundary-fail",
  params: {
    boundaries: 1,
    expected: 43,
  },
  run() {
    return asyncValue(42);
  },
  check(result) {
    if (result !== 43) {
      throw new Error(`Expected smoke result 43, received ${String(result)}`);
    }
  },
});

export const smokeRejectCase = defineCase({
  name: "async-promise-boundary-reject",
  params: {
    boundaries: 1,
    rejects: true,
  },
  async run() {
    await Promise.resolve();
    throw { kind: "failed" };
  },
  check() {
    throw new Error("Validation hook must not run after rejection");
  },
});
