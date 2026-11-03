import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript-api";
import { decode, encode } from "@jridgewell/sourcemap-codec";

import {
  applyTagIds,
  collectTagIdInsertions,
  createOutputProgram,
  insertTagIds,
} from "./tag-ids.mjs";

const factory = `/** @tsplus static fncts.TagOps __call */
export function makeTag<T>(/** @fncts id */ id: string = "runtime") { return {id}; }
`;

function fixture(t, files = {}, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-tag-ids-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.mkdirSync(path.join(directory, "src"));
  const sources = { "constructors.ts": factory, ...files };
  for (const [name, source] of Object.entries(sources))
    fs.writeFileSync(path.join(directory, "src", name), source);
  const project = path.join(directory, "tsconfig.json");
  fs.writeFileSync(
    project,
    JSON.stringify({
      compilerOptions: {
        noLib: true,
        target: "es2022",
        module: "preserve",
        moduleResolution: "bundler",
        rootDir: "src",
        outDir: "build",
        sourceMap: true,
        declaration: true,
        paths: { "@tags/*": ["./src/*"] },
        ...options,
      },
      include: ["src/*.ts"],
    }),
  );
  const config = ts.getParsedCommandLineOfConfigFile(
    project,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(String(d.messageText));
      },
    },
  );
  const program = ts.createProgram(config.fileNames, config.options);
  program.emit();
  const factorySource = path.join(directory, "src/constructors.ts");
  const output = (name = "use") => path.join(directory, `build/${name}.js`);
  return {
    directory,
    project,
    factorySource,
    output,
    collect(names = [output()]) {
      const files = new Set(names);
      const { program, factoryFile } = createOutputProgram(
        [project],
        files,
        factorySource,
      );
      return collectTagIdInsertions(program, factoryFile, files);
    },
    apply(names = [output()], extra = {}) {
      return applyTagIds(names, {
        projects: [project],
        factorySource,
        ...extra,
      });
    },
  };
}

function snapshot(directory) {
  const result = new Map();
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else result.set(file, fs.readFileSync(file, "utf8"));
    }
  }
  visit(directory);
  return result;
}

test("emitted factory aliases, namespace members, reexports, and lowered companion comma expressions receive distinct UUIDs", (t) => {
  const f = fixture(t, {
    "barrel.ts": 'export { makeTag as make } from "@tags/constructors";',
    "use.ts": `import { make } from "./barrel.js";
import * as tags from "@tags/constructors";
const companion = {};
export const a = make<string>();
export const b = tags.makeTag<number>();
export const c = (companion, tags.makeTag<boolean>(/* keep */));
export const d = (make)<object>();
`,
  });
  const before = snapshot(f.directory);
  const [change] = f.collect();
  assert.equal(change.positions.length, 4);
  assert.equal(f.apply(), 1);
  const updated = fs.readFileSync(f.output(), "utf8");
  const ids = [...updated.matchAll(/"([0-9a-f-]{36})"/g)].map(
    (match) => match[1],
  );
  assert.equal(ids.length, 4);
  assert.equal(new Set(ids).size, 4);
  for (const id of ids)
    assert.match(
      id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  assert.ok(updated.includes("/* keep */"));
  for (const [file, content] of before)
    if (file !== f.output() && file !== f.output() + ".map")
      assert.equal(fs.readFileSync(file, "utf8"), content, file);
  assert.equal(f.apply(), 0);
  assert.equal(fs.readFileSync(f.output(), "utf8"), updated);
});

test("same-spelled local functions, shadowed namespaces, constructors and raw nonfactory calls are not rewritten", (t) => {
  const f = fixture(t, {
    "use.ts": `import * as tags from "./constructors.js";
export const real = tags.makeTag();
function shadow(tags: {makeTag: () => number}) { return tags.makeTag(); }
function local() { const makeTag = () => 0; return makeTag(); }
const object = { makeTag: () => 0 }; object.makeTag();
class Tag { constructor(id?: string) {} }
new Tag();
`,
  });
  const [change] = f.collect();
  assert.equal(change.positions.length, 1);
  const before = fs.readFileSync(f.output(), "utf8");
  f.apply(undefined, { createId: () => "selected" });
  assert.equal(
    fs.readFileSync(f.output(), "utf8"),
    before.replace("tags.makeTag()", 'tags.makeTag("selected")'),
  );
});

test("all supplied arguments including undefined, spreads and side effects are preserved", (t) => {
  const f = fixture(t, {
    "use.ts": `import { makeTag } from "./constructors.js";
makeTag("explicit"); makeTag(undefined); makeTag(...[]); makeTag(sideEffect());
`,
  });
  const before = snapshot(f.directory);
  assert.deepEqual(f.collect(), []);
  assert.equal(f.apply(), 0);
  assert.deepEqual(snapshot(f.directory), before);
});

test("only listed emitted artifacts are changed, and re-emission generates fresh IDs", (t) => {
  const f = fixture(t, {
    "use.ts":
      'import { makeTag } from "./constructors.js"; export const tag = makeTag();',
    "other.ts":
      'import { makeTag } from "./constructors.js"; export const tag = makeTag();',
  });
  const raw = fs.readFileSync(f.output(), "utf8");
  const rawMap = fs.readFileSync(f.output() + ".map", "utf8");
  const other = fs.readFileSync(f.output("other"), "utf8");
  f.apply(undefined, { createId: () => "build-one" });
  assert.equal(fs.readFileSync(f.output("other"), "utf8"), other);
  const once = snapshot(f.directory);
  assert.equal(f.apply(), 0);
  assert.deepEqual(snapshot(f.directory), once);
  fs.writeFileSync(f.output(), raw);
  fs.writeFileSync(f.output() + ".map", rawMap);
  f.apply(undefined, { createId: () => "build-two" });
  assert.match(fs.readFileSync(f.output(), "utf8"), /makeTag\("build-two"\)/);
  assert.equal(
    fs
      .readFileSync(path.join(f.directory, "src/use.ts"), "utf8")
      .includes("build-two"),
    false,
  );
});

test("source maps move generated columns only, including multiple calls, Unicode, CRLF, and multiline trivia", () => {
  const source =
    'const emoji = "😀"; makeTag(/*keep*/); makeTag();\r\nmakeTag(//keep\r\n);';
  const positions = [...source.matchAll(/makeTag\(/g)].map((m) => m.index + 8);
  const file = ts.createSourceFile("out.js", source, ts.ScriptTarget.Latest);
  const mappings = [
    [
      [0, 0, 0, 0],
      [positions[0], 0, 0, 20],
      [positions[1], 0, 0, 40],
      [source.indexOf("\r"), 0, 0, 50],
    ],
    [
      [0, 0, 1, 0],
      [8, 0, 1, 8],
    ],
    [[0, 0, 2, 0]],
  ];
  const original = {
    version: 3,
    file: "out.js",
    sourceRoot: "../",
    sources: ["in.ts"],
    sourcesContent: ["original source"],
    names: [],
    mappings: encode(mappings),
  };
  const updated = insertTagIds(
    source,
    positions,
    () => "id",
    JSON.stringify(original),
  );
  const map = JSON.parse(updated.sourceMap);
  const shifted = decode(map.mappings);
  for (let line = 0; line < mappings.length; line++)
    for (let i = 0; i < mappings[line].length; i++) {
      const segment = mappings[line][i];
      const count = positions.filter((position) => {
        const loc = file.getLineAndCharacterOfPosition(position);
        return loc.line === line && loc.character <= segment[0];
      }).length;
      assert.deepEqual(shifted[line][i], [
        segment[0] + count * 4,
        ...segment.slice(1),
      ]);
    }
  assert.deepEqual({ ...map, mappings: original.mappings }, original);
  assert.equal(updated.source, source.replaceAll("makeTag(", 'makeTag("id"'));
});

test("an emitted literal is stable across module evaluations, while another build gets a different literal", () => {
  const first = insertTagIds("makeTag()", [8]).source;
  const second = insertTagIds("makeTag()", [8]).source;
  const evaluate = (code) => runInNewContext(code, { makeTag: (id) => id });
  assert.equal(evaluate(first), evaluate(first));
  assert.notEqual(evaluate(first), evaluate(second));
});

test("invalid maps and changed factory contracts fail before writing any files", (t) => {
  for (const mapUrl of [
    "missing.js.map",
    "data:application/json;base64,e30=",
  ]) {
    const f = fixture(t, {
      "use.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
    });
    fs.writeFileSync(
      f.output(),
      fs
        .readFileSync(f.output(), "utf8")
        .replace(/sourceMappingURL=.*/, "sourceMappingURL=" + mapUrl),
    );
    const before = snapshot(f.directory);
    assert.throws(() => f.apply());
    assert.deepEqual(snapshot(f.directory), before);
  }
  const f = fixture(t, {
    "constructors.ts": factory.replace("@fncts id", "@fncts other"),
    "use.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
  });
  const before = snapshot(f.directory);
  assert.throws(() => f.apply(), /contract has changed/);
  assert.deepEqual(snapshot(f.directory), before);
});

test("source paths are rejected as codemod write targets", (t) => {
  const f = fixture(t, {
    "use.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
  });
  assert.throws(
    () => f.apply([path.join(f.directory, "src/use.ts")]),
    /Not a configured JavaScript output/,
  );
});

test("check and dry-run leave sources and output untouched; invalid CLI arguments fail", (t) => {
  const f = fixture(t, {
    "use.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
  });
  const before = snapshot(f.directory);
  assert.equal(f.apply(undefined, { mode: "check" }), 1);
  assert.equal(f.apply(undefined, { mode: "dry-run" }), 1);
  assert.deepEqual(snapshot(f.directory), before);
  const invalid = spawnSync(
    process.execPath,
    ["scripts/tag-ids.mjs", "--unknown"],
    { encoding: "utf8" },
  );
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Unknown argument/);
});

test("standalone projects without a Tag dependency do not require base output", (t) => {
  const f = fixture(t, { "use.ts": "export const value = 1;" });
  assert.equal(
    f.apply(undefined, {
      factorySource: path.join(f.directory, "absent-factory.ts"),
    }),
    0,
  );
});

test("a referenced factory missing from the output graph fails instead of silently skipping calls", (t) => {
  const f = fixture(t, {
    "use.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
  });
  assert.throws(
    () =>
      f.apply(undefined, {
        factorySource: path.join(f.directory, "absent-factory.ts"),
      }),
    /No configured output for referenced Tag factory/,
  );
});

test("declaration-only factory bindings and noResolve projects fail closed", (t) => {
  const f = fixture(t, {
    "external.d.ts":
      "/** @tsplus static fncts.TagOps __call */\nexport declare function makeTag(/** @fncts id */ id?: string): unknown;",
    "use.ts": 'import { makeTag } from "@tags/external"; makeTag();',
  });
  assert.throws(
    () => f.apply(),
    /outside the configured JavaScript output graph/,
  );
  const noResolve = fixture(
    t,
    { "use.ts": "export const value = 1;" },
    { noResolve: true },
  );
  assert.throws(
    () => noResolve.apply(),
    /noResolve projects are not supported/,
  );
});

test("noEmit allowJs projects cannot turn source JavaScript into a codemod target", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fncts-noemit-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, "source.js");
  const before = "makeTag();";
  fs.writeFileSync(source, before);
  const project = path.join(directory, "tsconfig.json");
  fs.writeFileSync(
    project,
    JSON.stringify({
      compilerOptions: { allowJs: true, noEmit: true },
      files: [source],
    }),
  );
  assert.throws(
    () => applyTagIds([source], { projects: [project] }),
    /Not a configured JavaScript output/,
  );
  assert.equal(fs.readFileSync(source, "utf8"), before);
});

test("optional factory calls fail closed and a later invalid map prevents all batch writes", (t) => {
  const optional = fixture(t, {
    "use.ts": 'import { makeTag } from "./constructors.js"; makeTag?.();',
  });
  assert.throws(() => optional.apply(), /Optional factory call/);
  const f = fixture(t, {
    "use.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
    "other.ts": 'import { makeTag } from "./constructors.js"; makeTag();',
  });
  fs.writeFileSync(f.output("other") + ".map", "invalid JSON");
  const before = snapshot(f.directory);
  assert.throws(() => f.apply([f.output(), f.output("other")]));
  assert.deepEqual(snapshot(f.directory), before);
});
