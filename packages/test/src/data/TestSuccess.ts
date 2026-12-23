import type { FreeBooleanAlgebra } from "./FreeBooleanAlgebra.js";

export const enum TestSuccessTag {
  Succeeded = "Succeeded",
  Ignored = "Ignored",
}

export class Succeeded {
  readonly _tag = TestSuccessTag.Succeeded;
  constructor(readonly result: FreeBooleanAlgebra<void>) {}
}

export class Ignored {
  readonly _tag = TestSuccessTag.Ignored;
}

/**
 * @@ type fncts.test.TestSuccess
 */
export type TestSuccess = Succeeded | Ignored;

/**
 * @@ type fncts.test.TestSuccessOps
 */
export interface TestSuccessOps {}

export const TestSuccess: TestSuccessOps = {};

/**
 * @@ static fncts.test.TestSuccessOps Succeeded
 */
export function succeeded(result: FreeBooleanAlgebra<void>): TestSuccess {
  return new Succeeded(result);
}

/**
 * @@ static fncts.test.TestSuccessOps Ignored
 */
export const ignored = new Ignored();
