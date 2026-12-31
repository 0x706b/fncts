import type {} from "@fncts/base/global";
import type {} from "@fncts/io/global";
import type {} from "@fncts/test/global";

import { isEither } from "@fncts/base/data/Either";
import { isExit } from "@fncts/base/data/Exit";
import { isMaybe } from "@fncts/base/data/Maybe";
import { isTag } from "@fncts/base/data/Tag";
import { FiberTypeId, isFiber, SyntheticFiber } from "@fncts/io/Fiber/definition";
import { FiberRefTypeId, isFiberRef } from "@fncts/io/FiberRef/definition";
import { External, IOTypeId, isIO } from "@fncts/io/IO/definition";
import { Fail, Halt, Interrupt, isTExit, Retry, Succeed, TExitTypeId } from "@fncts/io/TExit/definition";
import { isTrue } from "@fncts/test/control/Assertion";
import { suite, test } from "@fncts/test/vitest";

class TestExternal extends External<never, never, number> {
  toIO: IO<never, never, number> = IO.succeedNow(42);
}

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

suite("io identity guards", () => {
  suite("isIO", () => {
    test("accepts all IO producer groups and retains shared identities", () => {
      const io       = IO.succeedNow(1);
      const external = new TestExternal();
      const stm      = STM.succeedNow(2);
      const just     = Just(3);
      const nothing  = Nothing<number>();
      const left     = Either.left("e");
      const right    = Either.right(4);
      const exitSucc = Exit.succeed(5);
      const exitFail = Exit.fail("e");
      const tag      = Tag<number>("io-identity-tag");

      return (
        isIO(io).assert(isTrue) &&
        isIO(external).assert(isTrue) &&
        isIO(stm).assert(isTrue) &&
        (isIO(just) && isMaybe(just)).assert(isTrue) &&
        (isIO(nothing) && isMaybe(nothing)).assert(isTrue) &&
        (isIO(left) && isEither(left)).assert(isTrue) &&
        (isIO(right) && isEither(right)).assert(isTrue) &&
        (isIO(exitSucc) && isExit(exitSucc)).assert(isTrue) &&
        (isIO(exitFail) && isExit(exitFail)).assert(isTrue) &&
        (isIO(tag) && isTag(tag)).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, io).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, external).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, stm).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, just).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, left).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, exitSucc).assert(isTrue) &&
        checkNegative(isIO, IOTypeId, tag).assert(isTrue)
      );
    });
  });

  suite("isFiber", () => {
    test("accepts SyntheticFiber and FiberRuntime and rejects invalid inputs", () => {
      const synthetic = new SyntheticFiber(
        FiberId.none,
        IO.succeedNow(Exit.succeed(1)),
        IO.succeedNow(Conc.empty()),
        IO.unit,
        IO.succeedNow(Nothing()),
        () => IO.unit,
      );
      const runtime = IO.succeedNow(1).unsafeRunFiber();

      return (
        isFiber(synthetic).assert(isTrue) &&
        isFiber(runtime).assert(isTrue) &&
        checkNegative(isFiber, FiberTypeId, synthetic).assert(isTrue) &&
        checkNegative(isFiber, FiberTypeId, runtime).assert(isTrue)
      );
    });
  });

  suite("isFiberRef", () => {
    test("accepts genuine FiberRef and rejects invalid inputs", () => {
      const ref = FiberRef.unsafeMake(0);
      return isFiberRef(ref).assert(isTrue) && checkNegative(isFiberRef, FiberRefTypeId, ref).assert(isTrue);
    });
  });

  suite("isTExit", () => {
    test("accepts all TExit variants and rejects invalid inputs", () => {
      const fail      = new Fail("e");
      const succeed   = new Succeed(1);
      const halt      = new Halt("boom");
      const interrupt = new Interrupt(FiberId.none);
      const retry     = new Retry();

      return (
        isTExit(fail).assert(isTrue) &&
        isTExit(succeed).assert(isTrue) &&
        isTExit(halt).assert(isTrue) &&
        isTExit(interrupt).assert(isTrue) &&
        isTExit(retry).assert(isTrue) &&
        checkNegative(isTExit, TExitTypeId, succeed).assert(isTrue)
      );
    });
  });
});
