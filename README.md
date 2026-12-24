# fncts

fncts is a TypeScript library for functional programming. It includes data
structures, an effect system, concurrency tools, and utilities.

## Setup

Local compiler setup supports Linux x64 only. You need Git, Node.js (see
[`.nvmrc`](.nvmrc)), npm, pnpm, and Go 1.27.

From the repository root, install dependencies and build the project:

```sh
pnpm install
pnpm build
```

Each `pnpm install` also prepares and builds the pinned compiler in the
`tsplus` Git submodule. This step can require network access.

If you install with `--ignore-scripts`, run `pnpm setup:compiler` before building.
Use `pnpm build` rather than the raw compiler because the build also adds IDs
that the library needs.

## Tests

Tests run compiled JavaScript, not TypeScript source. After each source or test
change, build before running tests:

```sh
pnpm build
pnpm test run
```

To build and test only the base package and its dependencies, run:

```sh
pnpm --filter @fncts/base test run
```
