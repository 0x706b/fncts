# Tasks: Local compiler submodule for fncts

Status: Planned. The design is approved. Implementation has not started, and every task remains incomplete.

Related documents: [Requirements](./requirements.md) and [Design](./design.md).

Implement these tasks in order after a separate explicit implementation request. Preserve unrelated local changes. If a blocker requires a design or scope change, stop and ask the user before proceeding.

Requirement references use the requirement heading and acceptance-criterion number. For example, R2.1 means criterion 1 under R2 in `requirements.md`. Mark a task complete only after its completion criteria pass.

## 1. Add the pinned compiler and setup command

- [x] 1.1 Add the compiler submodule.
  - Add `.gitmodules` and the `tsplus` submodule from `https://github.com/0x706b/tsplus.git`.
  - Pin the Git submodule entry to `ecdd93f70c2c84a53c038011a3db755253e7df4e`.
  - Keep the submodule outside pnpm's `packages/*` workspace membership.
  - Completion: The recorded URL, path, and revision match the design. The existing sibling checkout remains untouched. Generated packages and binaries are not part of the fncts changes.
  - Requirements: R1.1–R1.3.

- [x] 1.2 Implement and test explicit compiler setup.
  - Add `scripts/setup-compiler.mjs` and `scripts/setup-compiler.test.mjs` using the existing Node script/test conventions.
  - Resolve the fncts root from the script location and reject unsupported platforms before setup commands run.
  - Run the targeted submodule update, compiler `npm ci`, and `npx hereby typescript:build` in order, with the working directories specified in the design.
  - Stream command output, stop on failure, and make sure that the required package manifest, launcher, and Linux x64 executable exist before returning success.
  - Add `setup:compiler` to the root `package.json`. Do not add the install hook until task 2.1.
  - Test command order, working directories, unsupported-platform rejection, subprocess/spawn failures, missing outputs, and stopping before later steps.
  - Completion: The focused Node tests pass, and `pnpm setup:compiler` creates the required packages on Linux x64. Setup uses no forced checkout, remote-tip update, source cleanup, or dependency on installed fncts packages.
  - Requirements: R1.1–R1.3, R2.3–R2.5, R5.1–R5.2.

## 2. Connect installation and builds to the local compiler

- [x] 2.1 Add the early install hook and live compiler dependency.
  - Add `pnpm:devPreinstall` to invoke the same script as `setup:compiler`.
  - Change `@typescript/native` to `link:./tsplus/built/npm/typescript` without changing the stock `typescript` dependency.
  - Remove the Linux x64 compiler override and set `optimisticRepeatInstall: false` in `pnpm-workspace.yaml`.
  - Regenerate `pnpm-lock.yaml` through pnpm after compiler package output exists.
  - Completion: The native dependency is a link to the submodule output. Compiler dependency records contain no sibling paths, and the workspace configuration does not include the compiler's npm workspace.
  - Requirements: R2.1–R2.2, R3.1, R3.4, R4.2–R4.3.

- [x] 2.2 Correct and test the wrapper's default compiler path.
  - In `scripts/tsc.mjs`, resolve the native package manifest to its real filesystem path before deriving `bin/tsc.js`.
  - Add default-launcher tests in `scripts/tsc.test.mjs` with a disposable `built/npm` layout and adjacent fake native executable.
  - Test the linked package both normally and with symlink preservation enabled, without `FNCTS_TSC`.
  - Preserve existing override, working-directory, argument-validation, exit-status, emitted-file, and Tag-ID behavior.
  - Completion: Default resolution reaches the adjacent executable in both test modes. Existing wrapper regressions still pass, and root/package build scripts need no changes.
  - Requirements: R3.1–R3.4.

## 3. Update CI and contributor instructions

- [x] 3.1 Prepare submodules and Go in every install job.
  - Update `.github/workflows/check.yaml` and `.github/workflows/publish.yaml` to check out submodules recursively.
  - Run `./tsplus/.github/actions/setup-go` before each job's first dependency install.
  - Retain existing Node/pnpm setup, frozen installs, job dependencies, and artifact handling.
  - Account for the additional install inside `.github/changeset-version.cjs` through the prepared publish-job environment. Do not change its behavior unless implementation reveals a blocker that the user approves.
  - Completion: All four explicit check-workflow installs and the publish install run after submodule and Go preparation. The release-version install inherits the same prepared environment. No duplicate compiler-build step is added.
  - Requirements: R2.1–R2.2, R4.1–R4.3.

- [x] 3.2 Replace sibling-checkout instructions in the README.
  - Update `README.md` with the submodule source, prerequisites, Linux x64 restriction, and normal install/build sequence.
  - Explain rebuilding on every ordinary install, `pnpm setup:compiler`, the `--ignore-scripts` exception, and the retained `FNCTS_TSC` override.
  - Explain that the wrapper remains required for Tag-ID processing and the stock JavaScript API dependency remains separate.
  - Completion: The instructions match the implemented commands and failure behavior. They do not require a sibling repository, promise other-platform support, or imply that `FNCTS_TSC` bypasses install setup.
  - Requirements: R1.3, R2.3–R2.5, R3.2–R3.4, R5.3.

## 4. Validate clean setup, repeat setup, and compatibility

- [x] 4.1 Exercise installation and source safety in disposable checkouts.
  - Create a disposable checkout containing the proposed changes, with no sibling compiler repository, installed fncts dependencies, or generated compiler outputs.
  - Run `pnpm install --frozen-lockfile` with scripts enabled and without `FNCTS_TSC`.
  - Make sure that the initialized submodule matches the recorded revision and that the linked package/default wrapper resolve to compiler output inside that checkout.
  - Repeat the unchanged frozen install and make sure that the hook, compiler dependency install, and compiler package build run again. Make sure that subsequent wrapper execution uses the rebuilt output.
  - Make sure that neither frozen install changes `pnpm-lock.yaml`.
  - In a disposable Git fixture, exercise a submodule update that conflicts with source edits. Make sure that Git fails, the edits remain, and compiler installation/build do not run afterward.
  - Completion: Fresh setup, repeat setup, local compiler resolution, lockfile stability, and source-safety cases pass. Record the results without deleting or resetting files in the contributor's active checkout.
  - Requirements: R1.1–R1.3, R2.1–R2.5, R3.1, R4.2–R4.3, R5.1–R5.2.

- [x] 4.2 Run repository validation and close the task list.
  - From the fncts root, run `pnpm build`, then `pnpm test run`, then `pnpm test:tools`.
  - Make sure that compiler setup does not depend on a registry native compiler or the sibling checkout, and that emitted-JavaScript tests still run through the existing build/test flow.
  - Review the final changes for generated compiler artifacts, unrelated dependency changes, and unapproved scope expansion.
  - Record actual validation results and mark only completed tasks in this document. If a required command fails, report the blocker instead of marking validation complete.
  - Completion: All required commands pass, the final changes stay within the design, and the task status reflects actual completed work.
  - Requirements: R1.3, R3.1–R3.4, R4.1–R4.3, R5.3.

## Validation status

These tasks describe future implementation work. No implementation task is complete, and no install, build, or test result is claimed by this spec.
