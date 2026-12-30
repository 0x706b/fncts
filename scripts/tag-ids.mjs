#!/usr/bin/env node

import { decode, encode } from "@jridgewell/sourcemap-codec";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const workspace  = fileURLToPath(new URL("../", import.meta.url));
const tagFactory = path.join(
  workspace,
  "packages/base/src/data/Tag/constructors.ts",
);
const javascript = /\.(?:[cm]?js|jsx)$/;

function hasTag(node, name, comment) {
  return ts
    .getJSDocTags(node)
    .some((tag) => tag.tagName.text === name && tag.comment === comment);
}

function hasTsPlusTag(node, comment) {
  const sourceFile = node.getSourceFile();
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.pos);
  if (!ranges) return false;
  const target = `@@ ${comment}`;
  return ranges.some((range) => {
    const text = sourceFile.text.slice(range.pos, range.end);
    if (!text.startsWith("/**") || !text.endsWith("*/")) return false;
    return text
      .slice(3, -2)
      .split(/\r?\n/)
      .some((line) => line.replace(/^\s*\*?\s*/, "").trim() === target);
  });
}

/** Select calls to the emitted factory by declaration identity, never by callee spelling. */
export function collectTagIdInsertions(program, factoryFile, files) {
  const checker = program.getTypeChecker();
  const factory = program.getSourceFile(factoryFile);
  if (!factory)
    throw new Error(`Emitted Tag factory not found: ${factoryFile}`);
  const makeTag = factory.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === "makeTag",
  );
  if (
    !makeTag ||
    !hasTsPlusTag(makeTag, "static fncts.TagOps __call") ||
    makeTag.parameters.length !== 1 ||
    !hasTag(makeTag.parameters[0], "fncts", "id")
  ) {
    throw new Error(
      "The emitted fncts Tag factory contract has changed; no files were written.",
    );
  }
  const result = [];
  for (const source of program.getSourceFiles()) {
    if (
      source.isDeclarationFile ||
      !javascript.test(source.fileName) ||
      !files.has(path.resolve(source.fileName))
    )
      continue;
    const positions = [];
    function visit(node) {
      if (ts.isCallExpression(node) && node.arguments.length === 0) {
        const declaration = checker.getResolvedSignature(node)?.declaration;
        if (
          declaration &&
          declaration !== makeTag &&
          hasTsPlusTag(declaration, "static fncts.TagOps __call") &&
          declaration.parameters.some((parameter) =>
            hasTag(parameter, "fncts", "id"),
          )
        ) {
          throw new Error(
            `Tag factory resolved outside the configured JavaScript output graph in ${source.fileName}; no files were written.`,
          );
        }
        if (declaration === makeTag) {
          if (node.questionDotToken)
            throw new Error(
              `Optional factory call in ${source.fileName}; no files were written.`,
            );
          positions.push(node.arguments.pos);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    if (positions.length)
      result.push({
        fileName: source.fileName,
        source: source.text,
        positions,
      });
  }
  return result;
}

/** Preserve emitted text and move existing source-map segments past each inserted literal. */
export function insertTagIds(
  source,
  positions,
  createId = randomUUID,
  sourceMap,
) {
  const file = ts.createSourceFile(
    "output.js",
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS,
  );
  const edits = [...positions]
    .sort((a, b) => a - b)
    .map((position) => ({
      position,
      ...file.getLineAndCharacterOfPosition(position),
      text: JSON.stringify(createId()),
    }));
  if (new Set(positions).size !== positions.length)
    throw new Error("Duplicate Tag ID insertion position");
  let map;
  if (sourceMap) {
    map = JSON.parse(sourceMap);
    if (map.version !== 3 || typeof map.mappings !== "string" || map.sections)
      throw new Error(
        "Unsupported JavaScript source map; no files were written.",
      );
    const mappings    = decode(map.mappings);
    const editsByLine = new Map();
    for (const edit of edits) {
      if (!editsByLine.has(edit.line)) editsByLine.set(edit.line, []);
      editsByLine.get(edit.line).push(edit);
    }
    for (const [line, insertions] of editsByLine) {
      // Columns are relative to the original emitted text; apply all shifts together.
      for (const segment of mappings[line] ?? []) {
        segment[0] += insertions
          .filter((edit) => edit.character <= segment[0])
          .reduce((total, edit) => total + edit.text.length, 0);
      }
    }
    map.mappings = encode(mappings);
  }
  for (const edit of edits.toReversed())
    source =
      source.slice(0, edit.position) + edit.text + source.slice(edit.position);
  return { source, sourceMap: map ? JSON.stringify(map) : undefined };
}

export function readProjects(configFile, seen = new Set()) {
  configFile = path.resolve(configFile);
  if (fs.statSync(configFile).isDirectory())
    configFile = path.join(configFile, "tsconfig.json");
  if (seen.has(configFile)) return [];
  seen.add(configFile);
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configFile,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(
          ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
        );
      },
    },
  );
  const customOptions = new Set([
    "tsPlusEnabled",
    "tsPlusConfig",
    "tsPlusTypes",
    "stableTypeOrdering",
    "transformers",
    "experimentalHigherKindedTypes",
  ]);
  const errors = parsed.errors.filter(
    (diagnostic) =>
      !(
        diagnostic.code === 5023 &&
        [...customOptions].some(
          (name) =>
            ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n") ===
            `Unknown compiler option '${name}'.`,
        )
      ),
  );
  if (errors.length)
    throw new Error(
      ts.formatDiagnosticsWithColorAndContext(errors, {
        getCurrentDirectory: ts.sys.getCurrentDirectory,
        getCanonicalFileName: (name) => name,
        getNewLine: () => "\n",
      }),
    );
  return [
    ...(parsed.projectReferences ?? []).flatMap((reference) =>
      readProjects(reference.path, seen),
    ),
    ...(parsed.fileNames.length ? [parsed] : []),
  ];
}

function emittedFiles(config, source) {
  if (config.options.noEmit || config.options.emitDeclarationOnly) return [];
  return ts.getOutputFileNames(
    config,
    source,
    !ts.sys.useCaseSensitiveFileNames,
  );
}

/** Build a source-to-output resolver so tsconfig aliases point to JavaScript, not source declarations. */
export function createOutputProgram(
  projects,
  files,
  factorySource = tagFactory,
) {
  const configs = [];
  const seen    = new Set();
  for (const project of projects) configs.push(...readProjects(project, seen));
  const outputs = new Map();
  const owners  = new Map();
  for (const config of configs) {
    for (const source of config.fileNames) {
      const emitted = emittedFiles(config, source);
      const output  = emitted.find((name) => javascript.test(name));
      if (output && path.resolve(output) !== path.resolve(source)) {
        outputs.set(path.resolve(source), path.resolve(output));
        // Relative imports may resolve to a colocated .d.ts before their .js.
        for (const declaration of emitted.filter((name) =>
          /\.d\.[cm]?ts$/.test(name),
        ))
          outputs.set(path.resolve(declaration), path.resolve(output));
        owners.set(path.resolve(output), config.options);
      }
    }
  }
  const roots = [...files].map((name) => path.resolve(name));
  for (const file of roots) {
    if (!javascript.test(file) || !owners.has(file))
      throw new Error(`Not a configured JavaScript output: ${file}`);
    if (!fs.existsSync(file))
      throw new Error(`JavaScript output not found: ${file}`);
    if (owners.get(file).noResolve)
      throw new Error(
        "Build-time Tag IDs require module resolution; noResolve projects are not supported.",
      );
  }
  const options = {
    allowJs: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.Preserve,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  };
  const host              = ts.createCompilerHost(options);
  host.resolveModuleNames = (names, containingFile) =>
    names.map((name) => {
      const resolved = ts.resolveModuleName(
        name,
        containingFile,
        owners.get(path.resolve(containingFile)) ?? options,
        host,
      ).resolvedModule;
      if (!resolved) return undefined;
      const output = outputs.get(path.resolve(resolved.resolvedFileName));
      if (!output) return resolved;
      if (!fs.existsSync(output))
        throw new Error(`Build dependency output not found: ${output}`);
      return {
        ...resolved,
        resolvedFileName: output,
        extension: output.endsWith(".mjs")
          ? ts.Extension.Mjs
          : output.endsWith(".cjs")
            ? ts.Extension.Cjs
            : ts.Extension.Js,
      };
    });
  const factoryFile = outputs.get(path.resolve(factorySource));
  const program     = ts.createProgram({
    rootNames: [...new Set(factoryFile ? [...roots, factoryFile] : roots)],
    options,
    host,
  });
  if (!factoryFile) program.getTypeChecker();
  if (
    !factoryFile &&
    program
      .getSourceFiles()
      .some((source) =>
        source.statements.some((node) =>
          hasTsPlusTag(node, "static fncts.TagOps __call"),
        ),
      )
  ) {
    throw new Error(
      `No configured output for referenced Tag factory: ${factorySource}`,
    );
  }
  return { program, factoryFile };
}

function mapFor(fileName, source) {
  const matches = [...source.matchAll(/^\/\/[#@] sourceMappingURL=(.*)\r?$/gm)];
  if (!matches.length) return undefined;
  const url = matches.at(-1)[1].trim();
  if (url.startsWith("data:") || /^[a-z]+:/i.test(url))
    throw new Error(
      `Unsupported source map URL in ${fileName}; no files were written.`,
    );
  return path.resolve(path.dirname(fileName), decodeURIComponent(url));
}

/** Process only compiler-reported outputs; unchanged incremental artifacts keep their IDs. */
export function applyTagIds(
  files,
  {
    projects = [path.join(workspace, "tsconfig.json")],
    factorySource = tagFactory,
    mode = "write",
    createId = randomUUID,
  } = {},
) {
  files = new Set([...files].map((name) => path.resolve(name)));
  if (!files.size) return 0;
  const { program, factoryFile } = createOutputProgram(
    projects,
    files,
    factorySource,
  );
  if (!factoryFile) return 0;
  const changes = collectTagIdInsertions(program, factoryFile, files);
  const writes  = [];
  for (const change of changes) {
    const mapFile = mapFor(change.fileName, change.source);
    if (mapFile && mapFile !== change.fileName + ".map")
      throw new Error(
        `Unsupported source map path in ${change.fileName}; no files were written.`,
      );
    const sourceMap = mapFile ? fs.readFileSync(mapFile, "utf8") : undefined;
    const updated   = insertTagIds(
      change.source,
      change.positions,
      createId,
      sourceMap,
    );
    writes.push({
      fileName: change.fileName,
      before: change.source,
      after: updated.source,
    });
    if (mapFile)
      writes.push({
        fileName: mapFile,
        before: sourceMap,
        after: updated.sourceMap,
      });
    console.log(
      `${path.relative(workspace, change.fileName)}: ${change.positions.length} build-time Tag ID(s)`,
    );
  }
  // Validate the whole batch, including maps, before changing any artifacts.
  if (mode === "write") {
    for (const write of writes)
      if (fs.readFileSync(write.fileName, "utf8") !== write.before)
        throw new Error(`Output changed: ${write.fileName}`);
    for (const write of writes) fs.writeFileSync(write.fileName, write.after);
  }
  return changes.length;
}

export function runTagIds(args) {
  let mode       = "check";
  const projects = [],
    files = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (["--write", "--check", "--dry-run"].includes(arg)) mode = arg.slice(2);
    else if (arg === "--project" && args[i + 1])
      projects.push(path.resolve(args[++i]));
    else if (arg === "--file" && args[i + 1])
      files.push(path.resolve(args[++i]));
    else
      throw new Error(
        `Unknown argument: ${arg}. Use --write, --check, --dry-run, --project <tsconfig>, or --file <emitted.js>.`,
      );
  }
  const selected = projects.length
    ? projects
    : [path.join(workspace, "tsconfig.json")];
  if (!files.length) {
    const seen = new Set();
    for (const project of selected)
      for (const config of readProjects(project, seen))
        for (const source of config.fileNames) {
          const output = emittedFiles(config, source).find((name) =>
            javascript.test(name),
          );
          if (
            output &&
            path.resolve(output) !== path.resolve(source) &&
            fs.existsSync(output)
          )
            files.push(output);
        }
  }
  const changed = applyTagIds(files, { projects: selected, mode });
  console.log(
    `${mode}: ${changed} emitted file(s) ${mode === "write" ? "updated" : "need updates"}.`,
  );
  return mode === "check" && changed ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    process.exitCode = runTagIds(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
