# Design: Local compiler submodule for fncts

Status: Approved. This document records the approved design. Implementation has not started.

Related documents: [Requirements](./requirements.md) and [Tasks](./tasks.md).

All paths below are relative to the fncts repository. Compiler paths refer to the pinned source after it becomes the `tsplus` submodule.

## Overview and scope

Add the compiler as a Git submodule at `tsplus`. Run its existing package build before fncts resolves dependencies, and link fncts directly to the generated compiler package. Keep the existing compiler wrapper as the entry point for root and package builds.

The supported platform is Linux x64. Keep the stock `typescript` dependency for tools that need its JavaScript API. Do not change compiler source, public fncts APIs, Tag-ID behavior, or the existing sibling compiler checkout.

The compiler repository is `https://github.com/0x706b/tsplus.git`. Pin the initial submodule to:

```text
ecdd93f70c2c84a53c038011a3db755253e7df4e
```

The Git submodule entry records the compiler revision. It must not track the latest remote branch during setup.

## Current behavior and evidence

| Component | Current behavior |
| --- | --- |
| `package.json` | `@typescript/native` uses `file:../typescript-go/built/npm/typescript`. The separate `typescript` dependency provides the stock JavaScript API. |
| `pnpm-workspace.yaml` | The Linux x64 platform package override points to the sibling compiler checkout. Workspace packages are limited to `packages/*`. |
| `scripts/tsc.mjs` | Root builds and package `org:tsc` calls share argument validation, compiler execution, emitted-file tracking, and Tag-ID processing. `FNCTS_TSC` can select a native executable. |
| `scripts/tsc.test.mjs` | Existing tests mainly exercise the compiler override, not the default installed package. |
| `.github/workflows/check.yaml` and `publish.yaml` | Independent jobs install dependencies without preparing the compiler submodule or its Go toolchain. |
| `tsplus/Herebyfile.mjs` | The `typescript:build` task recreates `built/npm` and builds the main, WASI, and host-platform packages. |
| `tsplus/packages/typescript/lib/getExePath.js` | Execution from `built/npm/typescript/lib` locates the adjacent platform package directly. |

The compiler declares `bin/tsc.js`, but the fncts wrapper currently constructs `bin/tsc`. Correct that mismatch as part of the integration.

The inspected pnpm 11.2.2 implementation runs `pnpm:devPreinstall` before dependency resolution. Its default repeat-install shortcut can return before lifecycle hooks run. The design therefore uses the early hook and disables that shortcut.

External references: [pnpm scripts](https://pnpm.io/scripts) and [pnpm local linking](https://pnpm.io/cli/link). The version-specific lifecycle decisions above also rely on the inspected pnpm 11.2.2 source, not only the current website.

## Components and execution flow

### Compiler setup

Add `scripts/setup-compiler.mjs`. It must use only Node built-in modules because fncts dependencies do not exist when the install hook starts. Resolve the fncts root from the script location rather than the caller's working directory.

Both entries in the root `package.json` invoke that script:

```json
{
  "setup:compiler": "node ./scripts/setup-compiler.mjs",
  "pnpm:devPreinstall": "node ./scripts/setup-compiler.mjs"
}
```

The script performs these steps in order:

1. Require `process.platform === "linux"` and `process.arch === "x64"` before starting setup commands.
2. Run `git submodule update --init --recursive -- tsplus` from the fncts root.
3. Run `npm ci` from `tsplus`.
4. Run `npx hereby typescript:build` from `tsplus`.
5. Make sure that `built/npm/typescript/package.json`, `built/npm/typescript/bin/tsc.js`, and `built/npm/typescript-linux-x64/lib/tsc` exist in the submodule.

Stream subprocess output to the caller. Stop at the first failure, preserve a failing command's nonzero exit status where available, and return a nonzero status for spawn failures or missing outputs. Do not fall back to a registry compiler or the sibling checkout.

Run the complete sequence on every ordinary install. Do not add a cache marker or skip setup because generated files already exist. `npm ci` replaces the compiler's own `node_modules`, and the compiler package task replaces generated `built/npm` output. Neither operation authorizes cleanup of source edits.

Use no `--remote`, `--force`, reset, or source-cleanup commands. If normal submodule checkout cannot proceed without overwriting source edits, let Git fail and stop setup. Retry through `pnpm setup:compiler` or `pnpm install` after the contributor resolves the reported problem.

### Local dependency and install lifecycle

Change the root dependency to:

```json
{
  "@typescript/native": "link:./tsplus/built/npm/typescript"
}
```

Remove the Linux x64 platform override from `pnpm-workspace.yaml`. Add this workspace configuration:

```yaml
optimisticRepeatInstall: false
```

The `link:` dependency creates a symbolic link to the generated package. The compiler task removes and recreates that package directory, so the link must continue to use the stable output path rather than an installed snapshot. The generated compiler launcher can find its native executable in the adjacent `typescript-linux-x64` package without a separate installed platform dependency.

Keep the submodule outside pnpm's `packages/*` workspace membership. Its dependencies remain owned by its own npm manifest and lockfile. Keep fncts's stock `typescript` dependency unchanged.

Regenerate `pnpm-lock.yaml` after the local compiler package exists. Use pnpm to generate the lockfile rather than manually replacing package records. The resulting lockfile must describe the linked compiler and must no longer depend on sibling compiler paths.

The install flow is:

```text
pnpm install
  -> pnpm:devPreinstall
     -> Linux x64 guard
     -> initialize/update pinned submodule
     -> compiler npm ci
     -> compiler package build
     -> required output checks
  -> resolve/link fncts dependencies
  -> complete installation
```

`--ignore-scripts` bypasses automatic setup. Document that exception and the explicit setup command. Do not treat `FNCTS_TSC` as a bypass for compiler preparation during installation.

### Build wrapper

In `scripts/tsc.mjs`, resolve `@typescript/native/package.json` as before, then use `fs.realpathSync` to obtain its real filesystem path before deriving the default launcher. Invoke `bin/tsc.js` through Node.

The real path places the launcher under the submodule's `built/npm/typescript` directory even when symlink preservation is enabled. That path allows the compiler's existing `getExePath.js` logic to select the adjacent native executable.

Keep `FNCTS_TSC` as an explicit native-executable override. Preserve root and package working directories, argument validation, compiler arguments, exit handling, emitted-file filtering, and successful-build Tag-ID processing. Package build scripts and public exports do not need changes.

### CI and release preparation

In every checkout/install job in `.github/workflows/check.yaml` and `.github/workflows/publish.yaml`, enable recursive submodule checkout and prepare Go before `pnpm install`. Reuse the compiler's composite action at `./tsplus/.github/actions/setup-go`. The pinned action supplies the compiler's Go 1.27 setup and custom download configuration.

Retain existing fncts Node and pnpm setup, frozen installs, job dependencies, and build artifacts. Do not introduce a separate compiler-build step because the install hook owns that work. The install inside `.github/changeset-version.cjs` also uses the prepared publish-job environment and reruns the hook.

### Contributor instructions

Update the local-compiler section of `README.md`. Describe the submodule, required Git/Node/npm/pnpm/Go tools, Linux x64 restriction, and the normal `pnpm install` then `pnpm build` sequence. Explain that every ordinary install rebuilds the compiler and can require network access.

Document `pnpm setup:compiler`, the `--ignore-scripts` exception, the retained `FNCTS_TSC` override, and the continued need for the wrapper's Tag-ID processing. Remove sibling-checkout prerequisites from fncts instructions. Do not edit the separate workspace-level `fncts-local-build.md` guide in this change.

## Affected files and compatibility

| Path | Responsibility |
| --- | --- |
| `.gitmodules` and `tsplus` Git submodule entry | Record the compiler URL, path, and pinned revision. |
| `package.json` | Add setup script entries and the linked native dependency. |
| `pnpm-workspace.yaml` | Remove the platform override and disable the repeat-install shortcut. |
| `pnpm-lock.yaml` | Record the new local dependency. |
| `scripts/setup-compiler.mjs` and `scripts/setup-compiler.test.mjs` (new) | Implement and test setup. |
| `scripts/tsc.mjs` and `scripts/tsc.test.mjs` | Correct and test default compiler resolution. |
| `.github/workflows/check.yaml` and `.github/workflows/publish.yaml` | Prepare submodules and Go before every install. |
| `README.md` | Explain setup and its limits. |

There are no user-data migrations or public API changes. Existing fncts checkouts acquire a submodule and new generated compiler outputs on their next ordinary install. Do not commit generated packages or binaries.

## Error handling and operating limits

| Situation | Required response |
| --- | --- |
| Unsupported OS or architecture | Stop before setup commands and identify Linux x64 as the supported platform. |
| Git, npm, or compiler build fails | Show the command failure, stop setup, and fail installation. |
| Required compiler outputs are missing | Fail setup and identify the missing output. |
| Submodule checkout conflicts with source edits | Preserve the edits and report Git's failure without forced recovery. |
| Install scripts are disabled | Automatic setup does not run. Contributor instructions explain the explicit setup command. |

Assume one setup or build process per checkout. Do not run compiler setup concurrently with fncts compilation because setup replaces compiler output directories. This design does not add a process lock, retry system, or compiler cache.

The submodule URL, npm dependencies, Go dependencies, and compiler generation resources must be accessible to local development and CI. Rebuilding native and WASI output on every install is an accepted cost. Do not add a fallback compiler to hide a setup failure.

## Testing strategy and requirement coverage

Use the existing Node test runner for script tests. Setup tests can use disposable fixtures and stub executables to record command order and working directories without downloading or building the real compiler. Keep fixtures local to tests and do not add a production plugin or configuration system for test injection.

| Requirements | Test coverage |
| --- | --- |
| R1.1–R1.3 | Inspect the submodule URL/revision and run setup in a disposable checkout without a sibling compiler repository. |
| R2.1–R2.3 | Test setup order and working directories. Run fresh and unchanged repeated installs to prove that the early hook runs both times. |
| R2.4–R2.5 | Test unsupported-platform rejection, subprocess and spawn failures, missing outputs, and stopping before later steps. |
| R3.1 | Test the default launcher with a generated-directory fixture and with symlink preservation enabled. Make sure that it reaches the adjacent native executable. |
| R3.2–R3.4 | Retain wrapper tests for overrides, working directories, compiler failure, and Tag-ID processing. Run fncts builds and emitted-JavaScript tests with the stock API dependency retained. |
| R4.1–R4.3 | Inspect every CI install site and run fresh and repeated frozen installs. Make sure that both leave the committed fncts lockfile unchanged. |
| R5.1–R5.2 | Test a submodule checkout conflict in a disposable fixture. Make sure that the source edits remain and later setup commands do not run. |
| R5.3 | Review the README against the setup interface, prerequisites, bypass behavior, and platform restriction. |

For the integration test, use a disposable fncts checkout containing the proposed changes but no installed dependencies or generated compiler output. Do not delete outputs or dependencies in the contributor's active checkout. After a fresh frozen install, make sure that the wrapper resolves to the submodule compiler. Repeat the unchanged install and make sure that setup and the compiler build run again. Make sure that the wrapper uses the rebuilt executable rather than a stale installed copy.

From the fncts root, run the repository validation in this order:

```sh
pnpm build
pnpm test run
pnpm test:tools
```

The normal install uses `pnpm install --frozen-lockfile` for both integration passes. Script tests also run through the existing `pnpm test:tools` command. The design does not introduce a new test framework or claim that any proposed test already passes.

## Decisions and validation status

Use a root early-install hook instead of ordinary `preinstall` because the compiler package must exist before dependency resolution. Disable the repeat-install shortcut because rebuilding on every ordinary install is an explicit requirement.

Use one linked main compiler package instead of the existing `file:` package and platform override. The compiler already supports adjacent generated platform output, and the link avoids stale installed copies after regeneration.

Reuse the existing compiler package build and fncts wrapper instead of adding another compiler build mechanism. The wrapper remains necessary for Tag-ID processing.

A fresh subagent reviewed the proposed design with `ponytail-review` and reported no findings. The user approved the design. No unresolved design decision prevents implementation, but implementation requires a separate explicit request.

No installs, builds, or tests ran during spec preparation. Fresh setup, toolchain access, repeated-install behavior, and lockfile stability remain subject to implementation validation.
