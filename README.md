# fncts

## Local compiler

Workspace builds use the locally packaged native compiler from the sibling
`typescript-go` checkout, not the npm TypeScript CLI or a postinstall patch.
Generate the local packages in `typescript-go/built/npm/typescript` and
`typescript-go/built/npm/typescript-linux-x64` before installing dependencies:

```sh
pnpm install
pnpm build
```

The package dependency and platform override currently target the sibling checkout
and Linux x64. Set `FNCTS_TSC` to an absolute native compiler path to override the
installed package. Both the root
build and package `org:tsc` commands use `scripts/tsc.mjs`; package commands retain
the invoking package's working directory. The `typescript` dependency is the local native compiler. Tooling that needs
the JavaScript compiler API, including the build-time Tag-ID codemod, imports
`typescript-api`, an npm alias for TypeScript 6. It does not compile the
workspace or its tests.

Tools that import `typescript` directly can use the JavaScript API via the
process-scoped `scripts/typescript-api-register.mjs` Node resolution hook. The
workspace ESLint commands load it automatically; it redirects both CommonJS and
ES module imports, including TypeScript subpaths, without changing compiler
resolution in other processes. Run `pnpm build-lint-deps` before linting to
build the workspace packages used by the ESLint configuration. For another
Node-based tool that needs the API, start it with
`node --import ./scripts/typescript-api-register.mjs <tool-entrypoint> ...`.
This provides the stock TypeScript 6 API, not ts-plus semantic checking or a
native language service. Do not preload the hook for native compiler builds.

## Testing emitted JavaScript

Vitest runs `packages/*/build/test/**/*.test.js` in both local and CI runs.
Compile the tests and their dependencies with the native Go compiler first;
Vitest does not compile or type-check ts-plus source and does not load a
TypeScript compiler API plugin.

```sh
pnpm build                             # compile workspace sources and tests
pnpm test run                          # execute emitted tests
pnpm --filter @fncts/base test run      # compile and test one package (and build dependencies)
```

For an already compiled checkout, run a targeted test without recompiling:

```sh
pnpm exec vitest run --root packages/base build/test/data/duration.test.js
```

The package Vitest configs use `@fncts/config/vitest-aliases` to resolve fncts
package roots and subpaths to `packages/<name>/build/esm`, including the
`@fncts/test` helpers. They do not resolve to source `.ts` files or the published
`dist` exports, so building release bundles is not required for tests. CI uses
the same aliases with its downloaded build artifacts.

The root configuration caps concurrency at two workers to keep the property-based
suites within their existing timeouts without excessive CPU or memory pressure.
Use `pnpm test run --maxWorkers=N` to override that limit for your machine.

Recompile after source or test changes before running Vitest again. Watch mode
watches the emitted JavaScript, not TypeScript source; rerun the build wrapper
to update that output. Compiler watch mode is explicitly rejected by the wrapper,
because it cannot yet postprocess each watch cycle. Invoking the raw compiler
bypasses build-time Tag IDs and is not a substitute for the wrapper. Missing output, compiler diagnostics, or invalid
emitted JavaScript must be fixed in the compilation step, not bypassed with a
legacy compiler or a Vite source transform. A test run against stale artifacts
does not validate the current source.

The resolver alias regression tests need no compiled fncts packages:

```sh
node --test packages/config/vitest-aliases.test.js
```

## Build-time Tag IDs

The old `@fncts/transformers/id` emit plugin has been replaced by a JavaScript
output codemod. Both root and package builds run it automatically through
`scripts/tsc.mjs` after successful native compilation. Write ordinary `Tag<T>()`
source calls; no generated UUIDs are committed to TypeScript source.

The wrapper requests the compiler's actual emitted-file list, then inserts UUID
v4 literals into omitted-ID calls to the emitted `makeTag` factory. It processes
only JavaScript written by that successful compiler invocation, including test
output. TypeScript sources and declarations are never rewritten. Unchanged
incremental output retains its IDs; re-emitting an omitted-ID call generates a
fresh literal, matching the old plugin's build-time identity policy. Reprocessing
an already patched output file is idempotent. A literal is stable across separate
evaluations or copies of the same build artifact, not across rebuilds. Use an
explicit source ID when identity must survive rebuilds.

Explicit arguments are never replaced, including `undefined`, expressions, and
spreads. In particular, explicit `undefined` still requests the factory's runtime
UUID default. Constructors and unrelated functions named `makeTag` are untouched.

Selection uses stock TypeScript's checker on emitted JavaScript, matching the
actual factory declaration rather than generated namespace names or source
callee spelling. Import/re-export aliases, namespace members, shadowing, and the
compiler's lowered companion comma expressions are covered. Project-reference
outputs and tsconfig path aliases are resolved to emitted JavaScript rather than
source or declaration files. The factory's annotation/parameter-marker contract
is validated before editing. This is not a general ts-plus resolver or compiler
plugin bridge.

Insertions preserve emitted text and adjust generated columns in external v3
source maps, retaining original source coordinates and metadata. Unsupported
inline/indexed/remote maps and missing map files fail before modifying the batch.
Failed builds are not postprocessed; their partial output must not be consumed.
Use the wrapper and configured output paths (not CLI output-directory overrides)
for builds that need Tag IDs. `noResolve` projects are unsupported because factory
selection requires module resolution.

For inspection or repairing output produced by a raw compiler invocation:

```sh
pnpm check:tag-ids                     # check existing emitted JavaScript
node scripts/tag-ids.mjs --dry-run     # list pending output sites without writing
pnpm build:tag-ids                     # patch existing emitted JavaScript only
node scripts/tag-ids.mjs --write --project packages/http/tsconfig.build.json
node scripts/tag-ids.mjs --check --file packages/schema/build/esm/ASTAnnotation.js
pnpm test:tools
```

Without arguments the standalone tool inspects existing JavaScript outputs of
projects reachable from the root `tsconfig.json`. `--project` and `--file` may be
repeated; files must be configured JavaScript outputs, never source paths. Missing
build artifacts are not compiled by this standalone command. The wrapper is the
normal entry point and does not require a separate ID check before compilation.
