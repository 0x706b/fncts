import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const sourceScript = path.resolve("scripts/setup-compiler.mjs");
const requiredOutputs = [
  "built/npm/typescript/package.json",
  "built/npm/typescript/bin/tsc.js",
  "built/npm/typescript-linux-x64/lib/tsc",
  "built/local/tsc",
  "packages/typescript/dist/api/async/api.js",
  "packages/vite-plugin-tsplus/dist/index.js",
  "packages/vite-plugin-tsplus/dist/index.d.ts",
];

function createFixture(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-setup-compiler-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const scriptsDir = path.join(root, "scripts");
  const compilerDir = path.join(root, "tsplus");
  const binDir = path.join(root, "bin");
  const callerDir = path.join(root, "caller");
  const logFile = path.join(root, "commands.log");

  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(compilerDir, { recursive: true });
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(callerDir, { recursive: true });

  for (const relativePath of options.existingOutputs ?? []) {
    const outputPath = path.join(compilerDir, relativePath);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, "cached");
  }

  const scriptPath = path.join(scriptsDir, "setup-compiler.mjs");
  fs.copyFileSync(sourceScript, scriptPath);

  const createOutputs = options.createOutputs ?? requiredOutputs;
  const failStep = options.failStep ?? {};
  const omitCommands = new Set(options.omitCommands ?? []);

  for (const name of ["git", "npm", "npx"]) {
    if (omitCommands.has(name)) continue;
    const stubPath = path.join(binDir, name);
    const shouldCreate = name === "npx" ? createOutputs : [];
    const exitCode = failStep[name] ?? 0;
    const stub = `#!${process.execPath}
import fs from "node:fs";
import path from "node:path";
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify({ command: ${JSON.stringify(name)}, args: process.argv.slice(2), cwd: process.cwd() }) + "\\n");
for (const rel of ${JSON.stringify(shouldCreate)}) {
  const target = path.join(process.cwd(), rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, "stub");
}
process.exitCode = ${JSON.stringify(options.failArgs)} === undefined || process.argv.slice(2).join(" ") === ${JSON.stringify(options.failArgs)} ? ${JSON.stringify(exitCode)} : 0;
`;
    fs.writeFileSync(stubPath, stub, { mode: 0o755 });
  }

  return { root, compilerDir, binDir, callerDir, logFile, scriptPath };
}

function readLog(logFile) {
  if (!fs.existsSync(logFile)) return [];
  return fs
    .readFileSync(logFile, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function runSetup(fixture, extraNodeArgs = [], envOverrides = {}) {
  return spawnSync(process.execPath, [...extraNodeArgs, fixture.scriptPath], {
    cwd: fixture.callerDir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: fixture.binDir,
      FNCTS_USE_CACHED_COMPILER: "",
      ...envOverrides,
    },
  });
}

test("builds the compiler, local API executable, and Vitest plugin in order from resolved directories", (t) => {
  const fixture = createFixture(t);
  const result = runSetup(fixture);

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readLog(fixture.logFile), [
    {
      command: "git",
      args: ["submodule", "update", "--init", "--recursive", "--", "tsplus"],
      cwd: fixture.root,
    },
    {
      command: "npm",
      args: ["ci"],
      cwd: fixture.compilerDir,
    },
    {
      command: "npx",
      args: ["hereby", "typescript:build"],
      cwd: fixture.compilerDir,
    },
    {
      command: "npx",
      args: ["hereby", "local"],
      cwd: fixture.compilerDir,
    },
    {
      command: "npm",
      args: ["run", "build", "--workspace", "vite-plugin-tsplus"],
      cwd: fixture.compilerDir,
    },
  ]);
});

test("installs workspace dependencies while reusing complete cached outputs without rebuilding", (t) => {
  const fixture = createFixture(t, { existingOutputs: requiredOutputs });
  const result = runSetup(fixture, [], { FNCTS_USE_CACHED_COMPILER: "true" });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readLog(fixture.logFile), [
    {
      command: "git",
      args: ["submodule", "update", "--init", "--recursive", "--", "tsplus"],
      cwd: fixture.root,
    },
    {
      command: "npm",
      args: ["ci"],
      cwd: fixture.compilerDir,
    },
  ]);
  for (const relativePath of requiredOutputs) {
    assert.equal(
      fs.readFileSync(path.join(fixture.compilerDir, relativePath), "utf8"),
      "cached",
    );
  }
});

test("rebuilds existing outputs unless cache reuse is explicitly enabled", (t) => {
  for (const flag of ["", "false"]) {
    const fixture = createFixture(t, { existingOutputs: requiredOutputs });
    const result = runSetup(fixture, [], { FNCTS_USE_CACHED_COMPILER: flag });

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      readLog(fixture.logFile).map((entry) => entry.command),
      ["git", "npm", "npx", "npx", "npm"],
    );
  }
});

test("rejects incomplete cached outputs without rebuilding", (t) => {
  for (const missingOutput of requiredOutputs) {
    const fixture = createFixture(t, {
      existingOutputs: requiredOutputs.filter((file) => file !== missingOutput),
    });
    const result = runSetup(fixture, [], { FNCTS_USE_CACHED_COMPILER: "true" });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Required compiler output is missing/);
    assert.ok(result.stderr.includes(missingOutput));
    assert.deepEqual(
      readLog(fixture.logFile).map((entry) => entry.command),
      ["git", "npm"],
    );
  }
});

test("rejects unsupported platforms before running setup commands", (t) => {
  for (const override of [
    { platform: "darwin", arch: "x64" },
    { platform: "linux", arch: "arm64" },
  ]) {
    const fixture = createFixture(t);
    const preload = path.join(fixture.root, "platform-override.mjs");
    fs.writeFileSync(
      preload,
      `Object.defineProperty(process, "platform", { value: ${JSON.stringify(override.platform)} });
Object.defineProperty(process, "arch", { value: ${JSON.stringify(override.arch)} });
`,
    );
    for (const envOverrides of [{}, { FNCTS_USE_CACHED_COMPILER: "true" }]) {
      const result = runSetup(fixture, ["--import", preload], envOverrides);

      assert.equal(result.status, 1);
      assert.match(result.stderr, /Linux x64/i);
      assert.deepEqual(readLog(fixture.logFile), []);
    }
  }
});

test("stops and preserves exit code when a setup command fails", (t) => {
  for (const [failingCommand, expectedCommands] of [
    ["git", ["git"]],
    ["npm", ["git", "npm"]],
    ["npx", ["git", "npm", "npx"]],
  ]) {
    const fixture = createFixture(t, {
      failStep: { [failingCommand]: 23 },
    });
    const result = runSetup(fixture);

    assert.equal(result.status, 23, result.stderr);
    assert.deepEqual(
      readLog(fixture.logFile).map((entry) => entry.command),
      expectedCommands,
    );
  }
});

test("stops when workspace dependency installation fails with cached outputs", (t) => {
  const fixture = createFixture(t, {
    existingOutputs: requiredOutputs,
    failStep: { npm: 23 },
  });
  const result = runSetup(fixture, [], { FNCTS_USE_CACHED_COMPILER: "true" });

  assert.equal(result.status, 23, result.stderr);
  assert.match(result.stderr, /Command failed with exit code 23: npm ci/);
  assert.deepEqual(
    readLog(fixture.logFile).map((entry) => entry.command),
    ["git", "npm"],
  );
});

test("stops when the local API executable or Vitest plugin build fails", (t) => {
  for (const [command, args, expectedCommands] of [
    ["npx", "hereby local", ["git", "npm", "npx", "npx"]],
    [
      "npm",
      "run build --workspace vite-plugin-tsplus",
      ["git", "npm", "npx", "npx", "npm"],
    ],
  ]) {
    const fixture = createFixture(t, {
      failStep: { [command]: 23 },
      failArgs: args,
    });
    const result = runSetup(fixture);

    assert.equal(result.status, 23, result.stderr);
    assert.deepEqual(
      readLog(fixture.logFile).map((entry) => entry.command),
      expectedCommands,
    );
  }
});

test("fails when a required command cannot be spawned and does not continue", (t) => {
  for (const [missingCommand, expectedCommands] of [
    ["git", []],
    ["npm", ["git"]],
    ["npx", ["git", "npm"]],
  ]) {
    const fixture = createFixture(t, { omitCommands: [missingCommand] });
    const result = runSetup(fixture);

    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`Failed to run ${missingCommand}`));
    assert.deepEqual(
      readLog(fixture.logFile).map((entry) => entry.command),
      expectedCommands,
    );
  }
});

test("fails and identifies each missing required compiler output", (t) => {
  for (const missingOutput of requiredOutputs) {
    const fixture = createFixture(t, {
      createOutputs: requiredOutputs.filter((item) => item !== missingOutput),
    });
    const result = runSetup(fixture);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Required compiler output is missing/);
    assert.ok(
      result.stderr.includes(missingOutput),
      `Expected stderr to mention ${missingOutput}, got: ${result.stderr}`,
    );
  }
});
