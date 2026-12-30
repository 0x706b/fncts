#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const compilerDir = path.join(root, "tsplus");
const requiredOutputs = [
  "built/npm/typescript/package.json",
  "built/npm/typescript/bin/tsc.js",
  "built/npm/typescript-linux-x64/lib/tsc",
  "built/local/tsc",
  "packages/typescript/dist/api/async/api.js",
  "packages/vite-plugin-tsplus/dist/index.js",
  "packages/vite-plugin-tsplus/dist/index.d.ts",
];

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

if (process.platform !== "linux" || process.arch !== "x64") {
  fail(
    `Unsupported platform: ${process.platform} ${process.arch}. Compiler setup supports Linux x64 only.`,
  );
}

const setupSteps = [
  {
    command: "git",
    args: ["submodule", "update", "--init", "--recursive", "--", "tsplus"],
    cwd: root,
  },
  {
    command: "npm",
    args: ["ci"],
    cwd: compilerDir,
  },
];

const buildSteps = [
  {
    command: "npx",
    args: ["hereby", "typescript:build"],
    cwd: compilerDir,
  },
  // The plugin's workspace API resolves its compiler executable from built/local.
  {
    command: "npx",
    args: ["hereby", "local"],
    cwd: compilerDir,
  },
  {
    command: "npm",
    args: ["run", "build", "--workspace", "vite-plugin-tsplus"],
    cwd: compilerDir,
  },
];

// Cached build outputs still need npm's workspace dependency links.
const steps =
  process.env.FNCTS_USE_CACHED_COMPILER === "true"
    ? setupSteps
    : [...setupSteps, ...buildSteps];

for (const step of steps) {
  const result = spawnSync(step.command, step.args, {
    cwd: step.cwd,
    stdio: "inherit",
  });
  if (result.error) {
    fail(
      `Failed to run ${step.command} ${step.args.join(" ")}: ${result.error.message}`,
    );
  }
  if (result.status !== 0) {
    fail(
      `Command failed with exit code ${result.status ?? 1}: ${step.command} ${step.args.join(" ")}`,
      result.status ?? 1,
    );
  }
}

for (const relativePath of requiredOutputs) {
  const outputPath = path.join(compilerDir, relativePath);
  if (!fs.existsSync(outputPath)) {
    fail(`Required compiler output is missing: ${outputPath}`);
  }
}
