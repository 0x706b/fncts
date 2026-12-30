import { decode } from "@jridgewell/sourcemap-codec";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import tsplus from "vite-plugin-tsplus";
import { startVitest } from "vitest/node";

import { tagIds } from "./vite-tag-ids.js";
import { aliases } from "./vitest-aliases.js";

const workspace   = path.resolve(import.meta.dirname, "../..");
const factoryFile = path.join(workspace, "packages/base/src/data/Tag/constructors.ts");
const uuid        = /"([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})"/g;

function fixture(t, files = {}, compilerOptions = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-vite-tag-ids-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const [name, source] of Object.entries({ "use.ts": "export {};", ...files })) {
    fs.writeFileSync(path.join(directory, name), source);
  }
  fs.writeFileSync(
    path.join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "esnext",
        module: "preserve",
        moduleResolution: "bundler",
        noEmit: true,
        paths: { "@factory": [factoryFile] },
        ...compilerOptions,
      },
      include: ["*.ts"],
    }),
  );
  const plugin = tagIds();
  plugin.configResolved({ root: directory });
  return {
    directory,
    plugin,
    transform(source, name = "use.ts") {
      const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.Preserve, target: ts.ScriptTarget.ESNext },
      }).outputText;
      return { code, result: plugin.transform(code, path.join(directory, name)) };
    },
  };
}

function evaluate(code) {
  const output = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  }).outputText;
  const exports = {};
  const makeTag = (id = "runtime") => ({ id });
  runInNewContext(output, { exports, require: () => ({ makeTag, make: makeTag }) });
  return exports;
}

test("factory aliases, namespaces, reexports and companion comma expressions receive distinct IDs", (t) => {
  const f          = fixture(t, { "barrel.ts": 'export { makeTag as make } from "@factory";' });
  const { result } = f.transform(`import { make } from "./barrel.js";
import * as tags from "@factory";
const companion = {};
export const a = make<string>();
export const b = tags.makeTag<number>();
export const c = (companion, tags.makeTag<boolean>(/* keep */));
export const d = (make)<object>();
`);
  const ids = [...result.code.matchAll(uuid)].map((match) => match[1]);
  assert.equal(ids.length, 4);
  assert.equal(new Set(ids).size, 4);
  assert.match(result.code, /\/\* keep \*\//);
  assert.equal(f.plugin.transform(result.code, path.join(f.directory, "use.ts")), null);
  assert.equal(fs.readdirSync(f.directory).sort().join(","), "barrel.ts,tsconfig.json,use.ts");
});

test("same-spelled locals, shadowed namespaces and supplied arguments are left alone", (t) => {
  const f                = fixture(t);
  const { code, result } = f.transform(`import * as tags from "@factory";
export const real = tags.makeTag();
function shadow(tags: { makeTag: () => number }) { return tags.makeTag(); }
function local() { const makeTag = () => 0; return makeTag(); }
const object = { makeTag: () => 0 }; object.makeTag();
class Tag { constructor(id?: string) {} }
new Tag();
tags.makeTag("explicit"); tags.makeTag(undefined); tags.makeTag(...[]); tags.makeTag(sideEffect());
`);
  const [match] = result.code.matchAll(uuid);
  assert.ok(match);
  assert.equal(result.code.replace(JSON.stringify(match[1]), ""), code);
});

test("an inserted ID survives repeated calls and evaluations; re-emission creates a fresh ID", (t) => {
  const f      = fixture(t);
  const source = 'import { makeTag } from "@factory"; export function create() { return makeTag(); }';
  const first  = f.transform(source).result.code;
  const module = evaluate(first);
  const id     = module.create().id;
  assert.equal(module.create().id, id);
  assert.equal(evaluate(first).create().id, id);
  assert.notEqual(evaluate(f.transform(source).result.code).create().id, id);
});

test("identity maps preserve UTF-16 columns, CRLF and locations after multiple insertions", (t) => {
  const f    = fixture(t);
  const file = path.join(f.directory, "use.ts");
  const code =
    'import { makeTag } from "@factory";\r\nconst emoji = "😀"; makeTag(); makeTag(/*keep*/); const after = 1;\r\n';
  const result          = f.plugin.transform(code, file + "?t=123&v=456");
  const original        = code.split("\n")[1];
  const transformed     = result.code.split("\n")[1];
  const segments        = decode(result.map.mappings)[1];
  const originalColumn  = original.indexOf("after");
  const generatedColumn = transformed.indexOf("after");
  assert.ok(generatedColumn > originalColumn);
  assert.deepEqual(
    segments.find((segment) => segment[0] === generatedColumn),
    [generatedColumn, 0, 1, originalColumn],
  );
  assert.deepEqual(result.map.sources, [file]);
  assert.deepEqual(result.map.sourcesContent, [code]);
});

test("non-target requests are skipped and invalid transform inputs fail closed", (t) => {
  const f    = fixture(t);
  const code = 'import { makeTag } from "@factory"; makeTag();';
  const file = path.join(f.directory, "use.ts");
  for (const id of [
    "\0virtual.ts",
    "relative.ts",
    file + "?raw",
    file + "#fragment",
    file + "x",
    file.replace("use.ts", "use.d.ts"),
    path.join(f.directory, "node_modules/use.ts"),
  ]) {
    assert.equal(f.plugin.transform(code, id), null, id);
  }
  assert.equal(f.plugin.transform("export const value = 1;", file), null);
  assert.throws(() => f.plugin.transform("const value: string = makeTag();", file), /must run after tsplus/);
  assert.throws(
    () => f.plugin.transform('import { makeTag } from "@factory"; makeTag?.();', file),
    /Optional factory call/,
  );
  const noResolve = fixture(t, {}, { noResolve: true });
  assert.throws(() => noResolve.transform(code), /require module resolution/);
});

test("a different annotated factory is rejected rather than silently skipped", (t) => {
  const f = fixture(t, {
    "other.ts":
      '/** @@ static fncts.TagOps __call */\nexport function makeTag(/** @fncts id */ id = "runtime") { return { id }; }',
  });
  assert.throws(
    () => f.transform('import { makeTag } from "./other.js"; makeTag();'),
    /outside the configured JavaScript output graph/,
  );
});

test("a changed canonical factory contract fails closed even without a matching annotation", (t) => {
  const f         = fixture(t);
  const readFile  = ts.sys.readFile;
  ts.sys.readFile = (fileName, ...args) => {
    const source = readFile(fileName, ...args);
    return fileName === factoryFile
      ? source.replace("static fncts.TagOps __call", "static fncts.TagOps changed")
      : source;
  };
  try {
    assert.throws(() => f.transform('import { makeTag } from "@factory"; makeTag();'), /factory contract has changed/);
  } finally {
    ts.sys.readFile = readFile;
  }
});

test("watch invalidation refreshes inherited module-resolution options", (t) => {
  const f      = fixture(t, { "barrel.ts": 'export { makeTag } from "@factory";' });
  const source = 'import { makeTag } from "@alias"; makeTag();';
  assert.equal(f.transform(source).result, null);
  const config = path.join(f.directory, "tsconfig.json");
  const json   = JSON.parse(fs.readFileSync(config, "utf8"));
  json.compilerOptions.paths["@alias"] = ["./barrel.ts"];
  fs.writeFileSync(config, JSON.stringify(json));
  f.plugin.watchChange(config, { event: "update" });
  assert.ok(f.transform(source).result);
});

test("dependency parsing is reused, transformed roots stay fresh, and watch changes invalidate caches", (t) => {
  const f             = fixture(t, { "barrel.ts": 'export { makeTag } from "@factory";' });
  const source        = 'import { makeTag } from "./barrel.js"; makeTag();';
  const readFile      = ts.sys.readFile;
  const barrel        = path.join(f.directory, "barrel.ts");
  let reads           = 0;
  let dependencyReads = 0;
  ts.sys.readFile     = (fileName, ...args) => {
    if (fileName === factoryFile) reads += 1;
    if (fileName === barrel) dependencyReads += 1;
    return readFile(fileName, ...args);
  };
  try {
    assert.equal([...f.transform(source).result.code.matchAll(uuid)].length, 1);
    const initialReads           = reads;
    const initialDependencyReads = dependencyReads;
    assert.ok(initialReads > 0);
    assert.ok(initialDependencyReads > 0);
    assert.equal([...f.transform(source + " makeTag();").result.code.matchAll(uuid)].length, 2);
    assert.equal(reads, initialReads);
    assert.equal(dependencyReads, initialDependencyReads);

    fs.writeFileSync(barrel, 'export function makeTag() { return { id: "local" }; }');
    f.plugin.watchChange(barrel, { event: "update" });
    assert.equal(f.transform(source).result, null);
    assert.ok(dependencyReads > initialDependencyReads);
  } finally {
    ts.sys.readFile = readFile;
  }
});

test("modules without a factory dependency do not load the factory for semantic checking", (t) => {
  const f = fixture(t, {
    "other.ts": "/** @@ type fncts.TagOps */\nexport interface TagOps {}\nexport function local() { return 1; }",
  });
  const readFile  = ts.sys.readFile;
  let reads       = 0;
  ts.sys.readFile = (fileName, ...args) => {
    if (fileName === factoryFile) reads += 1;
    return readFile(fileName, ...args);
  };
  try {
    assert.equal(f.transform('import { local } from "./other.js"; local();').result, null);
    assert.equal(reads, 0);
  } finally {
    ts.sys.readFile = readFile;
  }
});

test(
  "real tsplus and Vitest compose Tag IDs and source maps without writing outputs",
  { timeout: 60_000 },
  async (t) => {
    const source = `import type {} from "@fncts/base/global";
import { expect, test } from "vitest";
interface Service { readonly value: number; }
export function createService() { return Tag<Service>().id; }
function createOther() { return Tag<Service>().id; }
test("Tag calls use compile-time IDs", () => {
  expect(createService()).toBe(createService());
  expect(createOther()).not.toBe(createService());
  expect(Tag<Service>("explicit").id).toBe("explicit");
});
`;
    const f = fixture(t, { "source.test.ts": source });
    fs.symlinkSync(path.join(workspace, "node_modules"), path.join(f.directory, "node_modules"), "dir");
    const config = path.join(f.directory, "tsconfig.json");
    fs.writeFileSync(
      config,
      JSON.stringify({
        extends: path.join(workspace, "tsconfig.vitest.json"),
        compilerOptions: { tsPlusConfig: path.join(workspace, "packages/config/tsplus.config.json") },
        include: ["./source.test.ts"],
      }),
    );
    const file   = path.join(f.directory, "source.test.ts");
    let captured;
    const vitest = await startVitest(
      ["source.test.ts"],
      {
        root: f.directory,
        config: false,
        run: true,
        watch: false,
        fsModuleCache: false,
        reporters: [],
        maxWorkers: 1,
        pool: "forks",
      },
      {
        plugins: [
          tsplus(),
          tagIds(),
          {
            name: "capture-tag-id-map",
            enforce: "post",
            transform(code, id) {
              if (id === file) captured = { code, map: this.getCombinedSourcemap() };
            },
          },
        ],
        resolve: { alias: aliases },
      },
    );
    try {
      assert.deepEqual(vitest.state.getUnhandledErrors(), []);
      const modules = vitest.state.getTestModules();
      assert.equal(modules.length, 1);
      assert.equal(modules[0].ok(), true, JSON.stringify(modules[0].errors(), null, 2));
      assert.ok(captured);
      const lines   = captured.code.split("\n");
      const line    = lines.findIndex((line) => line.includes("return ") && line.includes(".id"));
      const column  = lines[line].indexOf(".id") + 1;
      const segment = decode(captured.map.mappings)[line].findLast(
        (segment) => segment[0] <= column && segment.length > 1,
      );
      const sourceLine = source.split("\n")[3];
      assert.equal(segment[2], 3);
      assert.equal(segment[3], sourceLine.indexOf(".id") + 1);
      assert.equal(captured.map.sourcesContent[segment[1]], source);
      assert.equal(fs.readFileSync(file, "utf8"), source);
      assert.equal(fs.readdirSync(f.directory).sort().join(","), "node_modules,source.test.ts,tsconfig.json,use.ts");
    } finally {
      await vitest.close();
    }
  },
);
