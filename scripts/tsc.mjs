#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const args = process.argv.slice(2);
const fromPackage = args[0] === "--init-cwd";
if (fromPackage) args.shift();
const cwd = fromPackage
  ? (process.env.INIT_CWD ?? process.cwd())
  : process.cwd();
const compiler = process.env.FNCTS_TSC
  ? path.resolve(cwd, process.env.FNCTS_TSC)
  : fileURLToPath(import.meta.resolve("@typescript/native/package.json"));

try {
  if (!fs.existsSync(compiler))
    throw new Error(
      `Go compiler not found: ${compiler}. Install the local compiler package or set FNCTS_TSC to its native compiler binary.`,
    );
  const compilerArgs = process.env.FNCTS_TSC
    ? []
    : [path.join(path.dirname(fs.realpathSync(compiler)), "bin", "tsc.js")];
  // Parse effective arguments, including response files, in the compiler's cwd.
  const readFile = (file) => ts.sys.readFile(path.resolve(cwd, file));
  const command = ts.parseCommandLine(args, readFile);
  const build = ts.parseBuildCommand(args, readFile);
  const isBuild = build.buildOptions.build === true;
  const options = isBuild ? build.buildOptions : command.options;
  if (options.watch)
    throw new Error(
      "Watch mode is not supported by the build-time Tag-ID wrapper. Run a new build after source changes so emitted IDs are processed.",
    );
  if (options.noResolve)
    throw new Error(
      "Build-time Tag IDs require module resolution; noResolve is not supported.",
    );
  for (const option of [
    "outDir",
    "rootDir",
    "declarationDir",
    "outFile",
    "jsx",
    "mapRoot",
  ]) {
    if (option in options)
      throw new Error(
        `CLI --${option} overrides are not supported by the build-time Tag-ID wrapper. Configure output options in tsconfig instead.`,
      );
  }
  const result = spawnSync(compilerArgs.length ? process.execPath : compiler, [...compilerArgs, ...args, "--listEmittedFiles"], {
    cwd,
    encoding: "utf8",
    stdio: ["inherit", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  const files = new Set();
  const output = (result.stdout ?? "")
    .split(/(?<=\n)/)
    .filter((line) => {
      const match = /^TSFILE: (.+?)\r?\n?$/.exec(line);
      if (!match) return true;
      if (/\.(?:[cm]?js|jsx)$/.test(match[1]))
        files.add(path.resolve(cwd, match[1]));
      return options.listEmittedFiles === true;
    })
    .join("");
  process.stdout.write(output);
  process.stderr.write(result.stderr ?? "");
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  if (result.status === 0 && files.size) {
    const projects = isBuild
      ? build.projects
      : [command.options.project ?? ts.findConfigFile(cwd, ts.sys.fileExists)];
    if (projects.some((project) => !project))
      throw new Error("Build-time Tag IDs require a tsconfig project.");
    const { applyTagIds } = await import("./tag-ids.mjs");
    applyTagIds(files, {
      projects: projects.map((project) => path.resolve(cwd, project)),
    });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
