import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import ts from "typescript";

const wrapper = path.resolve("scripts/tsc.mjs");

test("forwards compiler arguments, package working directory, and exit status", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tsc-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const compiler = path.join(directory, "compiler.mjs");
  fs.writeFileSync(
    compiler,
    "console.log(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() })); process.exitCode = 7;",
  );
  const result = spawnSync(
    process.execPath,
    [wrapper, "--init-cwd", compiler, "-b", "--verbose"],
    {
      encoding: "utf8",
      env: { ...process.env, FNCTS_TSC: process.execPath, INIT_CWD: directory },
    },
  );
  assert.equal(result.status, 7, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    args: ["-b", "--verbose", "--listEmittedFiles"],
    cwd: directory,
  });
});

test("root builds use the current directory rather than INIT_CWD", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tsc-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const compiler = path.join(directory, "compiler.mjs");
  fs.writeFileSync(compiler, "console.log(process.cwd());");
  const result = spawnSync(process.execPath, [wrapper, compiler], {
    encoding: "utf8",
    env: { ...process.env, FNCTS_TSC: process.execPath, INIT_CWD: directory },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), process.cwd());
});

test("watch aliases and response files are rejected before starting the compiler", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tsc-watch-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, "watch.rsp"), "-b --watch");
  const compiler = path.join(directory, "compiler.mjs");
  fs.writeFileSync(compiler, 'console.log("compiler started");');
  for (const args of [["-b", "--watch"], ["-watch"], ["--w"], ["@watch.rsp"]]) {
    const result = spawnSync(
      process.execPath,
      [wrapper, "--init-cwd", compiler, ...args],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          FNCTS_TSC: process.execPath,
          INIT_CWD: directory,
        },
      },
    );
    assert.equal(result.status, 1, args.join(" "));
    assert.match(result.stderr, /Watch mode is not supported/);
    assert.equal(result.stdout, "");
  }
});

test("output-directory overrides are rejected before compilation", () => {
  const result = spawnSync(
    process.execPath,
    [wrapper, "--outDir", "different-output"],
    {
      encoding: "utf8",
      env: { ...process.env, FNCTS_TSC: process.execPath },
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Configure output options in tsconfig/);
});

test("failed builds do not postprocess emitted files", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tsc-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const output = path.join(directory, "output.js");
  fs.writeFileSync(output, "makeTag();");
  const compiler = path.join(directory, "compiler.mjs");
  fs.writeFileSync(
    compiler,
    `console.log(${JSON.stringify("TSFILE: " + output)}); process.exitCode = 7;`,
  );
  const result = spawnSync(process.execPath, [wrapper, compiler], {
    encoding: "utf8",
    env: { ...process.env, FNCTS_TSC: process.execPath },
  });
  assert.equal(result.status, 7, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(fs.readFileSync(output, "utf8"), "makeTag();");
});

test("successful builds patch only compiler-listed JavaScript and leave source and declarations untouched", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tsc-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const factorySource = path.resolve(
    "packages/base/src/data/Tag/constructors.ts",
  );
  const source = path.join(directory, "use.ts");
  const sourceText = "export const tag = Tag<string>();";
  fs.writeFileSync(source, sourceText);
  const config = path.join(directory, "tsconfig.json");
  fs.writeFileSync(
    config,
    JSON.stringify({
      compilerOptions: {
        rootDir: path.parse(directory).root,
        outDir: path.join(directory, "out"),
        declaration: true,
        noLib: true,
      },
      files: [source, factorySource],
    }),
  );
  const parsed = ts.getParsedCommandLineOfConfigFile(
    config,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: () => assert.fail("invalid fixture"),
    },
  );
  const outputFor = (file) =>
    ts
      .getOutputFileNames(parsed, file, !ts.sys.useCaseSensitiveFileNames)
      .find((name) => name.endsWith(".js"));
  const factoryOutput = outputFor(factorySource);
  const output = outputFor(source);
  for (const file of [factoryOutput, output])
    fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    factoryOutput,
    '/** @@ static fncts.TagOps __call */\nexport function makeTag(/** @fncts id */ id = "runtime") { return {id}; }',
  );
  const raw = `import { makeTag } from ${JSON.stringify(factoryOutput)}; export const tag = makeTag();`;
  fs.writeFileSync(output, raw);
  const declaration = output.replace(/\.js$/, ".d.ts");
  fs.writeFileSync(declaration, "export declare const tag: unknown;");
  const compiler = path.join(directory, "compiler.mjs");
  fs.writeFileSync(
    compiler,
    `console.log(${JSON.stringify("TSFILE: " + output)}); console.log(${JSON.stringify("TSFILE: " + declaration)});`,
  );
  const invoke = () =>
    spawnSync(
      process.execPath,
      [wrapper, "--init-cwd", compiler, "-p", config],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          FNCTS_TSC: process.execPath,
          INIT_CWD: directory,
        },
      },
    );
  const first = invoke();
  assert.equal(first.status, 0, first.stderr);
  const updated = fs.readFileSync(output, "utf8");
  assert.match(updated, /makeTag\("[0-9a-f-]{36}"\)/);
  assert.equal(fs.readFileSync(source, "utf8"), sourceText);
  assert.equal(
    fs.readFileSync(declaration, "utf8"),
    "export declare const tag: unknown;",
  );
  assert.equal(invoke().status, 0);
  assert.equal(fs.readFileSync(output, "utf8"), updated);
  // A successful no-emit/incremental invocation must not scan and patch unlisted output.
  fs.writeFileSync(output, raw);
  fs.writeFileSync(compiler, "");
  assert.equal(invoke().status, 0);
  assert.equal(fs.readFileSync(output, "utf8"), raw);
});

test("missing compiler gives an actionable failure", () => {
  const result = spawnSync(process.execPath, [wrapper, "--version"], {
    encoding: "utf8",
    env: {
      ...process.env,
      FNCTS_TSC: path.join(os.tmpdir(), "fncts-missing-compiler", "tsc"),
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Go compiler not found.*FNCTS_TSC/);
});

test("default launcher resolves the real built/npm path and adjacent native executable with and without symlink preservation", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tsc-default-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const scriptsDir = path.join(root, "scripts");
  const builtNpmDir = path.join(root, "tsplus", "built", "npm");
  const tsPkgDir = path.join(builtNpmDir, "typescript");
  const platformPkg = `typescript-${process.platform}-${process.arch}`;
  const exePath = path.join(builtNpmDir, platformPkg, "lib", "tsc");
  const scopeDir = path.join(root, "node_modules", "@typescript");

  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(path.join(tsPkgDir, "bin"), { recursive: true });
  fs.mkdirSync(path.join(tsPkgDir, "lib"), { recursive: true });
  fs.mkdirSync(path.dirname(exePath), { recursive: true });
  fs.mkdirSync(scopeDir, { recursive: true });

  const fixtureWrapper = path.join(scriptsDir, "tsc.mjs");
  fs.copyFileSync(wrapper, fixtureWrapper);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ type: "module" }));
  fs.symlinkSync(
    path.resolve("node_modules/typescript"),
    path.join(root, "node_modules", "typescript"),
    "dir",
  );
  fs.symlinkSync(
    path.relative(scopeDir, tsPkgDir),
    path.join(scopeDir, "native"),
    "dir",
  );

  fs.writeFileSync(
    path.join(tsPkgDir, "package.json"),
    JSON.stringify({
      name: "typescript",
      type: "module",
      bin: { tsc: "./bin/tsc.js" },
      exports: { "./package.json": "./package.json" },
    }),
  );
  fs.writeFileSync(
    path.join(tsPkgDir, "bin", "tsc.js"),
    '#!/usr/bin/env node\nimport "../lib/tsc.js";\n',
  );
  fs.writeFileSync(
    path.join(tsPkgDir, "lib", "tsc.js"),
    `import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
if (!dir.replace(/\\\\/g, "/").endsWith("/built/npm/typescript/lib")) {
  console.error("Expected real built/npm/typescript/lib path, got: " + dir);
  process.exit(1);
}
const exe = path.resolve(dir, "..", "..", ${JSON.stringify(platformPkg)}, "lib", "tsc");
const result = spawnSync(exe, [dir, ...process.argv.slice(2)], { stdio: "inherit" });
process.exitCode = result.status ?? 1;
`,
  );
  fs.writeFileSync(
    exePath,
    `#!${process.execPath}
console.log(JSON.stringify({ exe: process.argv[1], libDir: process.argv[2], args: process.argv.slice(3), cwd: process.cwd() }));
`,
    { mode: 0o755 },
  );

  for (const [label, extraEnv, extraNodeArgs] of [
    ["default", {}, []],
    ["preserve symlinks", { NODE_PRESERVE_SYMLINKS: "1" }, ["--preserve-symlinks"]],
  ]) {
    const env = { ...process.env, ...extraEnv };
    delete env.FNCTS_TSC;
    const result = spawnSync(
      process.execPath,
      [...extraNodeArgs, fixtureWrapper, "--version"],
      {
        cwd: root,
        encoding: "utf8",
        env,
      },
    );
    assert.equal(result.status, 0, `${label}: ${result.stderr}`);
    assert.deepEqual(
      JSON.parse(result.stdout),
      {
        exe: exePath,
        libDir: path.join(tsPkgDir, "lib"),
        args: ["--version", "--listEmittedFiles"],
        cwd: root,
      },
      label,
    );
  }
});
