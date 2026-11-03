import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

import { aliases } from "./vitest-aliases.js";

const packagesDir = path.resolve(import.meta.dirname, "..");

function resolveAlias(specifier) {
  const alias = aliases.find(({ find }) => find.test(specifier));
  return alias ? specifier.replace(alias.find, alias.replacement) : specifier;
}

test("vitest-aliases resolves package roots to emitted JavaScript", () => {
  for (const name of ["base", "io", "observable", "schema", "test", "typelevel"]) {
    assert.equal(resolveAlias(`@fncts/${name}`), path.join(packagesDir, name, "build", "esm", "index.js"));
  }
});

test("vitest-aliases preserves subpaths and explicit JavaScript extensions", () => {
  for (const subpath of ["vitest", "vitest.js", "control/Assertion", "control/Assertion.js"]) {
    assert.equal(resolveAlias(`@fncts/test/${subpath}`), path.join(packagesDir, "test", "build", "esm", subpath));
  }
});

test("vitest-aliases leaves unrelated packages untouched", () => {
  for (const specifier of ["vitest", "@fncts/config/vitest-aliases", "@fncts/base-extra", "@fncts/transformers/id"]) {
    assert.equal(resolveAlias(specifier), specifier);
  }
});
