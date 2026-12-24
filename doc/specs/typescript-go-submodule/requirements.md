# Requirements: Local compiler submodule for fncts

Status: Requirements for the approved design. Implementation has not started.

Related documents: [Design](./design.md) and [Tasks](./tasks.md).

## Goal

Contributors and CI must build fncts with a compiler stored inside the fncts checkout. They must not need the existing sibling repository or a published native compiler package.

The compiler repository is `https://github.com/0x706b/tsplus.git`. Its initial pinned revision is:

```text
ecdd93f70c2c84a53c038011a3db755253e7df4e
```

The supported platform is Linux x64.

## R1. Compiler source and revision

As a contributor, I want fncts to record its compiler source and revision so that a fresh checkout uses the intended compiler.

### Acceptance criteria

1. WHEN a contributor initializes the compiler submodule, THEN fncts SHALL obtain the compiler at `tsplus/` inside the fncts repository.
2. WHEN a fresh checkout prepares the compiler, THEN setup SHALL use the revision recorded by fncts rather than the latest remote branch revision.
3. WHEN setup or a build runs, THEN it SHALL NOT require or modify the existing sibling `typescript-go` checkout.

## R2. Automatic and explicit compiler setup

As a contributor, I want dependency installation to prepare the compiler so that I do not need a separate manual build procedure.

### Acceptance criteria

1. WHEN a contributor runs an ordinary `pnpm install` with scripts enabled on Linux x64, THEN setup SHALL build the compiler packages before fncts resolves its local compiler dependency.
2. WHEN a contributor repeats that install without changing fncts dependencies, THEN setup SHALL again install the compiler's npm dependencies and rebuild its packages.
3. WHEN a contributor runs `pnpm setup:compiler`, THEN it SHALL perform the same compiler preparation used by installation.
4. WHEN setup runs on an unsupported platform, THEN it SHALL stop with an error that identifies Linux x64 as the supported platform.
5. IF a setup command fails or required compiler outputs are missing, THEN setup SHALL report failure and SHALL NOT report the compiler as ready.

An ordinary install excludes explicit bypasses such as `--ignore-scripts`.

## R3. Compiler use and compatibility

As a contributor, I want fncts builds to use the prepared compiler without changing existing build behavior.

### Acceptance criteria

1. WHEN the normal fncts build runs without `FNCTS_TSC`, THEN it SHALL execute the compiler built inside the submodule, not a stale installed copy or the stock TypeScript compiler.
2. WHEN a root or package build succeeds and emits JavaScript, THEN the existing build wrapper SHALL retain its Tag-ID processing.
3. WHEN a contributor sets `FNCTS_TSC`, THEN the wrapper SHALL retain its existing compiler-override behavior.
4. WHEN tooling imports the stock `typescript` JavaScript API, THEN that dependency SHALL remain available separately from the native compiler.

## R4. CI and frozen installation

As a maintainer, I want clean CI jobs to prepare the same compiler as local development.

### Acceptance criteria

1. WHEN a check or publish job installs fncts dependencies, THEN its environment SHALL provide the compiler submodule and required toolchain before compiler setup runs.
2. WHEN a fresh checkout runs `pnpm install --frozen-lockfile`, THEN the install SHALL succeed without a sibling repository or prebuilt compiler outputs, provided the required tools and network resources are available.
3. WHEN fresh and repeated frozen installs succeed, THEN they SHALL leave the committed fncts lockfile unchanged.

## R5. Source safety and instructions

As a contributor, I want setup failures to preserve source edits and explain how compiler preparation works.

### Acceptance criteria

1. IF updating the submodule would overwrite source edits, THEN setup SHALL fail rather than force the checkout or discard those edits.
2. WHEN setup prepares the compiler, THEN it SHALL NOT reset or clean source files to recover from a failure.
3. WHEN a contributor reads the setup instructions, THEN those instructions SHALL identify the prerequisites, Linux x64 limit, automatic rebuild behavior, explicit setup command, and `--ignore-scripts` exception.

## Explicit exclusions

This change does not include:

- Compiler source changes or automatic updates to the latest compiler revision.
- Support for other platforms.
- Migration of tools away from the stock TypeScript JavaScript API.
- Changes to fncts public APIs or Tag-ID behavior.
- CI job restructuring or a compiler-build cache.

Rebuilding on every install is an agreed requirement. There is no install-time performance target.

## Validation status

The proposed design received a read-only review with no findings. The user then approved the design and requested the remaining spec documents. Design approval does not authorize implementation or prove that the proposed setup works.

No installs, builds, or tests ran during requirements preparation. Fresh-install behavior and build duration remain unverified.
