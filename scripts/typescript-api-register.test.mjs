import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";

const register = path.resolve("scripts/typescript-api-register.mjs");

test("tooling resolves TypeScript's JavaScript API without changing the native package", () => {
  const script = `
    import { createRequire } from "node:module";
    const require = createRequire(import.meta.url);
    const ts = require("typescript");
    const esm = await import("typescript");
    const parser = require("@typescript-eslint/parser");
    const ast = parser.parse("const value: number = 1;");
    console.log(JSON.stringify({ version: ts.version, packageVersion: require("typescript/package.json").version, same: ts === esm.default, api: typeof ts.createProgram, kind: ast.body[0].type }));
  `;
  const result = spawnSync(process.execPath, ["--import", register, "--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { version: "6.0.3", packageVersion: "6.0.3", same: true, api: "function", kind: "VariableDeclaration" });

  const native = spawnSync(process.execPath, ["-p", "require('typescript').version"], { encoding: "utf8" });
  assert.equal(native.status, 0, native.stderr);
  assert.notEqual(native.stdout.trim(), "6.0.3");
});
