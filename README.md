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

Each `pnpm install` also prepares and builds the pinned compiler and Vitest
plugin in the `tsplus` Git submodule. This step can require network access.

If you install with `--ignore-scripts`, run `pnpm setup:compiler` before building.
Use `pnpm build` rather than the raw compiler because the build also adds IDs
that the library needs.

## Update the compiler pin

The `tsplus` submodule pin records the compiler commit used by this repository.
Before updating it, save or commit any changes in the `tsplus` submodule.

From the repository root, fetch the compiler commits and check out the desired
commit. Replace `<commit>` with its commit hash:

```sh
git submodule update --init --recursive -- tsplus
git -C tsplus fetch origin
git -C tsplus checkout --detach <commit>
git add tsplus
```

Stage the new pin before running compiler setup. Setup updates the submodule to
the staged pin. Build the compiler and validate the project:

```sh
pnpm setup:compiler
pnpm build
pnpm build-pack && CI=1 pnpm test run
```

Review the staged submodule change with `git diff --cached --submodule` and
commit the updated pin with any changes needed for the new compiler.

## Tests

Vitest runs TypeScript tests and workspace dependencies through the local
`vite-plugin-tsplus` integration. Source aliases and `tsconfig.vitest.json` let
tests use library changes without a rebuild:

```sh
pnpm test run
```

The `tagIds()` plugin from `@fncts/config/vite-tag-ids` runs after tsplus and
applies build-time Tag-ID processing in memory. Explicit IDs stay unchanged.
Each transformed module keeps its inserted IDs across evaluations. A fresh
module transform generates new IDs.

To test only the base package, run:

```sh
pnpm --filter @fncts/base test run
```
