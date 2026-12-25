import { isObject } from "@fncts/base/util/predicates";
import { IOEnv } from "@fncts/io/IOEnv";
import { Random } from "@fncts/io/Random";
import { LiveRandom } from "@fncts/io/Random/live";
import { genTo } from "@fncts/schema/Gen";
import { Sized } from "@fncts/test/control/Sized";

// TestRandom excludes the upper integer bound, so these tests use a seeded production RNG.
suite("Gen interpreter", () => {
  test.io(
    "object schemas generate only non-null objects",
    IOEnv.services.locallyWith((services) => services.add(new LiveRandom(1), Random.Tag))(
      Sized.withSize(5)(
        genTo(Schema.object)
          .sample.forever.filterMap((sample) => sample)
          .take(16)
          .runCollect.map((samples) => samples.every((sample) => isObject(sample.value)).assert(isTrue)),
      ),
    ),
  );

  const optional = Schema.fromAST<readonly [1, "x"?]>(
    AST.createTuple(
      Vector(AST.createElement(AST.createLiteral(1), false), AST.createElement(AST.createLiteral("x"), true)),
      Nothing(),
      true,
    ),
  );
  test.io(
    "optional tuples generate both the required prefix and the full length",
    IOEnv.services.locallyWith((services) => services.add(new LiveRandom(1), Random.Tag))(
      genTo(optional)
        .sample.forever.filterMap((sample) => sample)
        .take(64)
        .runCollect.map((samples) => {
          const values = Array.from(samples, (sample) => sample.value);
          return (
            values.some((value) => value.length === 1).assert(isTrue) &&
            values.some((value) => value.length === 2).assert(isTrue) &&
            values.every((value) => value[0] === 1 && (value.length === 1 || value[1] === "x")).assert(isTrue)
          );
        }),
    ),
  );
});
