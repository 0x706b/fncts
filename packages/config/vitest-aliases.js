import path from "node:path";

const projectDir = path.resolve(import.meta.dirname, "..", "..");

const packages = [
  "base",
  "cache",
  "express",
  "http",
  "io",
  "node",
  "observable",
  "pattern",
  "query",
  "react",
  "schema",
  "scripts",
  "test",
  "typelevel",
];

export const aliases = packages.flatMap((name) => [
  {
    find: RegExp(`^@fncts\/${name}$`),
    replacement: path.resolve(projectDir, "packages", name, "build", "esm", "index.js"),
  },
  {
    find: RegExp(`^@fncts\/${name}\/(.*)$`),
    replacement: path.resolve(projectDir, "packages", name, "build", "esm", "$1"),
  },
]);
