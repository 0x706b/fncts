import type {} from "@fncts/base/global";
import type {} from "@fncts/test/global";

import { Datum, DatumTypeId, isDatum } from "@fncts/base/data/Datum";
import { Environment, EnvironmentTypeId, isEnvironment } from "@fncts/base/data/Environment";
import { Composite, FiberId, FiberIdTypeId, isFiberId } from "@fncts/base/data/FiberId";
import { isTag, Tag, TagTypeId } from "@fncts/base/data/Tag";
import { hasInheritedTypeId } from "@fncts/base/util/predicates";
import { isFalse, isTrue } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

const IOTypeId = Symbol.for("fncts.io.IO");

function checkNegative(guard: (u: unknown) => boolean, typeId: symbol, sample: object): boolean {
  const shadowed = Object.create(Object.getPrototypeOf(sample));
  Object.assign(shadowed, sample);
  Object.defineProperty(shadowed, typeId, { value: typeId, configurable: true });
  const wrongInherited = Object.create({ [typeId]: Symbol.for("wrong") });

  return (
    !guard({ ...sample }) &&
    !guard({ [typeId]: typeId }) &&
    !guard(shadowed) &&
    guard(Object.create({ [typeId]: typeId })) &&
    !guard(wrongInherited) &&
    !guard({}) &&
    !guard(null) &&
    !guard(undefined) &&
    !guard(0) &&
    !guard("str") &&
    !guard(true) &&
    !guard(Symbol())
  );
}

suite("base data identity guards", () => {
  test("isDatum accepts all Datum variants and rejects invalid inputs", () => {
    const initial = Datum.initial();
    const pending = Datum.pending();
    const refresh = Datum.refresh(1);
    const replete = Datum.replete(2);

    return (
      isDatum(initial).assert(isTrue) &&
      isDatum(pending).assert(isTrue) &&
      isDatum(refresh).assert(isTrue) &&
      isDatum(replete).assert(isTrue) &&
      checkNegative(isDatum, DatumTypeId, replete).assert(isTrue)
    );
  });

  test("isEnvironment accepts genuine Environment and rejects invalid inputs", () => {
    const env = Environment.empty;

    return isEnvironment(env).assert(isTrue) && checkNegative(isEnvironment, EnvironmentTypeId, env).assert(isTrue);
  });

  test("isFiberId accepts None, Runtime, and Composite and rejects invalid inputs", () => {
    const none      = FiberId.none;
    const runtime   = FiberId.unsafeMake();
    const composite = new Composite(HashSet.from([runtime]));

    return (
      isFiberId(none).assert(isTrue) &&
      isFiberId(runtime).assert(isTrue) &&
      isFiberId(composite).assert(isTrue) &&
      checkNegative(isFiberId, FiberIdTypeId, runtime).assert(isTrue)
    );
  });

  test("isTag accepts genuine Tag, retains inherited IO marker, and rejects invalid inputs", () => {
    const tag = Tag<number>("test-tag");

    return (
      isTag(tag).assert(isTrue) &&
      hasInheritedTypeId(tag, IOTypeId).assert(isTrue) &&
      checkNegative(isTag, TagTypeId, tag).assert(isTrue) &&
      hasInheritedTypeId({ ...tag }, IOTypeId).assert(isFalse)
    );
  });
});
