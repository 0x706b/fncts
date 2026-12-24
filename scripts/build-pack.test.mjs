import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = JSON.parse(fs.readFileSync("package.json", "utf8"));
const packages = fs
  .readdirSync("packages")
  .map((name) => path.join("packages", name, "package.json"))
  .filter((file) => fs.existsSync(file))
  .map((file) => ({ file, ...JSON.parse(fs.readFileSync(file, "utf8")) }));

test("workspace packaging compiles before parallel artifact builds", () => {
  assert.equal(
    root.scripts["build-pack"],
    "pnpm build && pnpm -r --parallel --if-present run build-dist",
  );
});

test("package packaging preserves standalone compilation without recompiling artifacts", () => {
  for (const { name, scripts = {} } of packages) {
    if (scripts["build-js"]) {
      assert.equal(
        scripts["build-pack"],
        "pnpm build && pnpm build-dist",
        name,
      );
      assert.equal(scripts["build-dist"], "pnpm build-js && fncts-pack", name);
    }
  }

  const eslint = packages.find(({ name }) => name === "@fncts/eslint-config");
  assert.equal(eslint.scripts["build-pack"], "pnpm build-dist");
  assert.equal(eslint.scripts["build-dist"], "pnpm build && fncts-pack mjs");

  const scripts = packages.find(({ name }) => name === "@fncts/scripts");
  assert.equal(scripts.scripts["build-pack"], "pnpm build");
  assert.equal(scripts.scripts["build-dist"], undefined);
});

test("root compilation covers every package with a TypeScript build", () => {
  const config = JSON.parse(fs.readFileSync("tsconfig.json", "utf8"));
  const projects = new Set(
    config.references.map((reference) => path.normalize(reference.path)),
  );

  for (const { name, file, scripts = {} } of packages) {
    if (scripts.build?.includes("org:tsc")) {
      assert.ok(
        projects.has(path.dirname(file)),
        `${name} is missing from root project references`,
      );
    }
  }
});
