import type { TestAnnotationMap } from "./TestAnnotationMap.js";
import type { ShowDoc as ShowDocType } from "@fncts/base/data/Showable";

import { ShowDoc } from "@fncts/base/data/Showable";
import { matchTag_ } from "@fncts/base/util/pattern";

export interface Failed {
  readonly _tag: "Failed";
}

export const Failed: Failed = {
  _tag: "Failed",
};

export interface Passed {
  readonly _tag: "Passed";
}

export const Passed: Passed = {
  _tag: "Passed",
};

export interface Ignored {
  readonly _tag: "Ignored";
}

export const Ignored: Ignored = {
  _tag: "Ignored",
};

export type Status = Failed | Passed | Ignored;

interface Test {
  readonly _tag: "Test";
}

export const Test: ResultType = {
  _tag: "Test",
};

export interface Suite {
  readonly _tag: "Suite";
}

export const Suite: ResultType = {
  _tag: "Suite",
};

export interface Other {
  readonly _tag: "Other";
}

export const Other: ResultType = {
  _tag: "Other",
};

export type ResultType = Test | Suite | Other;

/**
 * @@ type fncts.test.ExecutionResult
 */
export class ExecutionResult {
  constructor(
    readonly resultType: ResultType,
    readonly label: string,
    readonly status: Status,
    readonly offset: number,
    readonly annotations: List<TestAnnotationMap>,
    readonly doc: ShowDocType,
  ) {}
  withAnnotations(annotations: List<TestAnnotationMap>): ExecutionResult {
    return new ExecutionResult(this.resultType, this.label, this.status, this.offset, annotations, this.doc);
  }
}

export function rendered(
  caseType: ResultType,
  label: string,
  status: Status,
  offset: number,
  doc: ShowDocType,
): ExecutionResult {
  return new ExecutionResult(caseType, label, status, offset, Nil(), doc);
}

/**
 * @@ pipeable-operator fncts.test.ExecutionResult &&
 */
export function and(that: ExecutionResult) {
  return (self: ExecutionResult): ExecutionResult => {
    if (self.status._tag === "Ignored") {
      return that;
    }
    if (that.status._tag === "Ignored") {
      return self;
    }
    if (self.status._tag === "Failed" && that.status._tag === "Failed") {
      return new ExecutionResult(
        self.resultType,
        self.label,
        self.status,
        self.offset,
        self.annotations,
        ShowDoc.lines([self.doc, that.doc]),
      );
    }
    if (self.status._tag === "Passed") {
      return that;
    }
    if (that.status._tag === "Passed") {
      return self;
    }
    throw new Error("BUG");
  };
}

/**
 * @@ pipeable-operator fncts.test.ExecutionResult ||
 */
export function or(that: ExecutionResult) {
  return (self: ExecutionResult): ExecutionResult => {
    if (self.status._tag === "Ignored") {
      return that;
    }
    if (that.status._tag === "Ignored") {
      return self;
    }
    if (self.status._tag === "Failed" && that.status._tag === "Failed") {
      return new ExecutionResult(
        self.resultType,
        self.label,
        self.status,
        self.offset,
        self.annotations,
        ShowDoc.lines([self.doc, that.doc]),
      );
    }
    if (self.status._tag === "Passed") {
      return self;
    }
    if (that.status._tag === "Passed") {
      return that;
    }
    throw new Error("BUG");
  };
}

/**
 * @@ getter fncts.test.ExecutionResult invert
 */
export function invert(self: ExecutionResult): ExecutionResult {
  return matchTag_(self.status, {
    Ignored: () => self,
    Failed: () => new ExecutionResult(self.resultType, self.label, Passed, self.offset, self.annotations, self.doc),
    Passed: () => new ExecutionResult(self.resultType, self.label, Failed, self.offset, self.annotations, self.doc),
  });
}
