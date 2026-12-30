import { encode } from "@jridgewell/sourcemap-codec";
import path from "node:path";
import ts from "typescript";
import { filterModuleId } from "vite-plugin-tsplus";

import { collectTagIdInsertions, insertTagIds, readProjects } from "../../scripts/tag-ids.mjs";

const factoryFile = path.resolve(import.meta.dirname, "../base/src/data/Tag/constructors.ts");

function hasEmptyCall(node) {
  return (ts.isCallExpression(node) && node.arguments.length === 0) || ts.forEachChild(node, hasEmptyCall);
}

function identityMap(code, fileName) {
  return JSON.stringify({
    version: 3,
    names: [],
    sources: [fileName],
    sourcesContent: [code],
    mappings: encode(
      code
        .split("\n")
        .map((line, index) => Array.from({ length: line.length + 1 }, (_, column) => [column, 0, index, column])),
    ),
  });
}

function createProgramFactory(project) {
  const options       = { ...project.options, allowJs: true, noEmit: true, types: [] };
  const host          = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile;
  const sourceFiles   = new Map();
  const resolutions   = ts.createModuleResolutionCache(host.getCurrentDirectory(), host.getCanonicalFileName, options);
  let currentSource;
  let currentFile;

  host.getSourceFile = (fileName, ...args) => {
    if (fileName === currentSource.fileName) return currentSource;
    if (!sourceFiles.has(fileName)) sourceFiles.set(fileName, getSourceFile(fileName, ...args));
    return sourceFiles.get(fileName);
  };
  host.resolveModuleNames = (names, containingFile) =>
    names.map(
      (name) =>
        ts.resolveModuleName(
          name,
          containingFile === currentSource.fileName ? currentFile : containingFile,
          options,
          host,
          resolutions,
        ).resolvedModule,
    );

  return (source, fileName, includeFactory = false) => {
    currentSource   = source;
    currentFile     = fileName;
    const rootNames = includeFactory ? [source.fileName, factoryFile] : [source.fileName];
    return ts.createProgram({ rootNames, options, host });
  };
}

/**
 * Add build-time Tag IDs to JavaScript emitted by vite-plugin-tsplus.
 * @param {{ tsconfig?: string }} [options]
 * @returns {import("vite").Plugin}
 */
export function tagIds(options = {}) {
  let configFile;
  let projects;
  const programs = new Map();

  function invalidate() {
    projects = undefined;
    programs.clear();
  }

  return {
    name: "fncts-tag-ids",
    enforce: "post",
    configResolved(config) {
      configFile = path.resolve(config.root, options.tsconfig ?? "tsconfig.json");
      invalidate();
    },
    watchChange: invalidate,
    closeBundle: invalidate,
    transform(code, id) {
      const module = filterModuleId(id);
      if (!module) return null;

      const virtualFile = `${module.filePath}.fncts-tag-ids.js`;
      const source      = ts.createSourceFile(virtualFile, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
      if (!hasEmptyCall(source)) return null;

      // eslint-disable-next-line @0x706b/align-assignments/align-assignments
      projects ??= readProjects(configFile);

      const project = projects.find((project) => project.fileNames.includes(module.filePath)) ?? projects.at(-1);

      if (!project) throw new Error(`No source project found in ${configFile}.`);
      if (project.options.noResolve) throw new Error("Build-time Tag IDs require module resolution.");

      if (!programs.has(project)) programs.set(project, createProgramFactory(project));
      const createProgram = programs.get(project);
      let program         = createProgram(source, module.filePath);
      if (program.getSyntacticDiagnostics(source).length) {
        throw new Error("fncts-tag-ids must run after tsplus and receive JavaScript.");
      }
      // This is only a negative filter; declaration identity still selects calls.
      if (
        !program.getSourceFile(factoryFile) &&
        !program.getSourceFiles().some((file) => file.text.includes("static fncts.TagOps __call"))
      )
        return null;
      if (!program.getSourceFile(factoryFile)) program = createProgram(source, module.filePath, true);
      const [change] = collectTagIdInsertions(program, factoryFile, new Set([virtualFile]));
      if (!change) return null;

      // Return a JS-to-JS map; Vite composes it with the preceding tsplus map.
      const updated = insertTagIds(code, change.positions, undefined, identityMap(code, module.filePath));
      return { code: updated.source, map: JSON.parse(updated.sourceMap) };
    },
  };
}
