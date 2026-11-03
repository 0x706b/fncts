import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import ts from "typescript-api";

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
    '/** @tsplus static fncts.TagOps __call */\nexport function makeTag(/** @fncts id */ id = "runtime") { return {id}; }',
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
