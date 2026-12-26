import { NoSuchElementError } from "@fncts/base/data/exceptions";
import { ShowDoc } from "@fncts/base/data/Showable/ShowDoc";
import { isObject } from "@fncts/base/util/predicates";

export type TraceMap = Readonly<Record<string, string>>;

export type FileReader = (filePath: string) => UIO<Maybe<string>>;

export interface ResolveTracePathOptions {
  readonly cwd?: string;
  readonly readFile?: FileReader;
  readonly traceMap?: TraceMap;
}

export interface SourceSnippetOptions extends ResolveTracePathOptions {
  readonly contextLines?: number;
}

type PatternToken =
  | { readonly kind: "literal"; readonly value: string }
  | { readonly kind: "group"; readonly index: number; readonly body: string };

const ABSOLUTE_PATH_REGEX = /^(?:\/|[a-zA-Z]:[/\\])/;
const DRIVE_PREFIX_REGEX  = /^[a-zA-Z]:/;
const TSCONFIG_CANDIDATES = ["tsconfig.test.json", "tsconfig.build.json", "tsconfig.json"] as const;
const PLACEHOLDER_REGEX   = /\$(\d+)/g;
const REGEX_META_REGEX    = /[.*+?^${}()|[\]\\]/g;
const JSON_COMMENTS_REGEX = /"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g;
const TRAILING_COMMA_RE   = /,\s*([}\]])/g;

const traceMapCache = new Map<string, TraceMap | null>();

const getProcessCwd: UIO<Maybe<string>> = IO.succeed(() => {
  if (typeof process !== "undefined" && typeof process.cwd === "function") {
    return Just(process.cwd());
  }
  return Nothing();
});

export function defaultFileReader(filePath: string): UIO<Maybe<string>> {
  return IO.defer(() => {
    if (typeof process === "undefined") {
      return IO.succeedNow(Nothing());
    }
    const getBuiltinModule = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    if (typeof getBuiltinModule !== "function") {
      return IO.succeedNow(Nothing());
    }
    const fs = getBuiltinModule("node:fs/promises") as
      { readFile?: (path: string, encoding: string) => Promise<string> } | undefined;
    if (fs === undefined || typeof fs.readFile !== "function") {
      return IO.succeedNow(Nothing());
    }
    return IO.fromPromise(() => fs.readFile!(filePath, "utf8"))
      .map(Maybe.just)
      .catchAll(() => IO.succeedNow(Nothing()));
  });
}

function normalizeSlashes(p: string): string {
  return p.replace(/\\/g, "/");
}

function isAbsolutePath(p: string): boolean {
  return ABSOLUTE_PATH_REGEX.test(p);
}

function stripTrailingSlashes(p: string): string {
  const normalized = normalizeSlashes(p);
  if (normalized === "/") {
    return "/";
  }
  if (/^[a-zA-Z]:\/+$/.test(normalized)) {
    return normalized.slice(0, 3);
  }
  return normalized.replace(/\/+$/, "");
}

function dirname(p: string): string {
  const normalized = stripTrailingSlashes(p);
  const lastSlash  = normalized.lastIndexOf("/");
  if (lastSlash === -1) {
    return ".";
  }
  if (lastSlash === 0) {
    return "/";
  }
  if (DRIVE_PREFIX_REGEX.test(normalized) && lastSlash === 2) {
    return normalized.slice(0, 3);
  }
  return normalized.slice(0, lastSlash);
}

function resolveRelativePath(baseDir: string, relPath: string): string {
  const normRel = normalizeSlashes(relPath);
  if (isAbsolutePath(normRel)) {
    return normRel;
  }
  const combined                = `${stripTrailingSlashes(baseDir)}/${normRel}`;
  const isRoot                  = combined.startsWith("/");
  const drive                   = DRIVE_PREFIX_REGEX.exec(combined)?.[0] ?? "";
  const body                    = drive !== "" ? combined.slice(drive.length) : combined;
  const segments: Array<string> = [];

  for (const part of body.split("/")) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") {
        segments.pop();
      }
      continue;
    }
    segments.push(part);
  }

  if (drive !== "") {
    return `${drive}/${segments.join("/")}`;
  }
  return isRoot ? `/${segments.join("/")}` : segments.join("/");
}

function parentDirs(startDir: string): ReadonlyArray<string> {
  const dirs: Array<string> = [];
  let current               = stripTrailingSlashes(startDir);
  while (true) {
    dirs.push(current);
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return dirs;
}

function parseJsonSafe(content: string): Maybe<Record<string, unknown>> {
  try {
    const stripped = content
      .replace(JSON_COMMENTS_REGEX, (match) => (match.startsWith('"') ? match : ""))
      .replace(TRAILING_COMMA_RE, "$1");
    const parsed: unknown = JSON.parse(stripped);
    return isObject(parsed) ? Just(parsed as Record<string, unknown>) : Nothing();
  } catch {
    return Nothing();
  }
}

function safeRead(readFile: FileReader, filePath: string): UIO<Maybe<string>> {
  return IO.defer(() => readFile(filePath)).catchAllCause(() => IO.succeedNow(Nothing()));
}

function extractTraceMap(json: Record<string, unknown>): Maybe<TraceMap> {
  const raw = json.traceMap;
  if (!isObject(raw)) {
    return Nothing();
  }
  const result: Record<string, string> = {};
  let hasEntry = false;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") {
      result[key] = value;
      hasEntry    = true;
    }
  }
  return hasEntry ? Just(result) : Nothing();
}

function readTraceMapFile(configPath: string, readFile: FileReader): FIO<NoSuchElementError, TraceMap> {
  return safeRead(readFile, configPath).flatMap((maybeContent) =>
    IO.fromMaybeNow(maybeContent.flatMap(parseJsonSafe).flatMap(extractTraceMap)),
  );
}

function readJsonFile(filePath: string, readFile: FileReader): FIO<NoSuchElementError, Record<string, unknown>> {
  return safeRead(readFile, filePath).flatMap((maybeContent) => IO.fromMaybeNow(maybeContent.flatMap(parseJsonSafe)));
}

function readTsPlusConfigFromJson(
  json: Record<string, unknown>,
  dir: string,
  readFile: FileReader,
): FIO<NoSuchElementError, TraceMap> {
  const compilerOptions = isObject(json.compilerOptions)
    ? (json.compilerOptions as Record<string, unknown>)
    : undefined;
  const tsPlusConfig = compilerOptions?.tsPlusConfig;
  if (typeof tsPlusConfig !== "string") {
    return IO.failNow(new NoSuchElementError("No tsPlusConfig in tsconfig"));
  }
  return readTraceMapFile(resolveRelativePath(dir, tsPlusConfig), readFile);
}

function tsConfigCandidates(resolvedPath: string): ReadonlyNonEmptyArray<string> {
  if (resolvedPath.endsWith(".json")) {
    return [resolvedPath];
  }
  return [resolvedPath, `${resolvedPath}.json`];
}

function readTraceMapFromTsConfigChain(
  tsConfigPath: string,
  readFile: FileReader,
  visited: ReadonlySet<string> = new Set(),
): FIO<NoSuchElementError, TraceMap> {
  if (visited.has(tsConfigPath)) {
    return IO.failNow(new NoSuchElementError("Already visited tsconfig"));
  }
  const nextVisited = new Set(visited);
  nextVisited.add(tsConfigPath);
  return readJsonFile(tsConfigPath, readFile).flatMap((json) => {
    const dir = dirname(tsConfigPath);
    return readTsPlusConfigFromJson(json, dir, readFile)
      .orElse(checkExtendedTsConfig(json, dir, readFile, nextVisited))
      .orElse(readTraceMapFile(resolveRelativePath(dir, "tsplus.config.json"), readFile));
  });
}

function checkExtendedTsConfig(
  json: Record<string, unknown>,
  dir: string,
  readFile: FileReader,
  visited: ReadonlySet<string> = new Set(),
): FIO<NoSuchElementError, TraceMap> {
  const extRaw  = json.extends;
  const extList =
    typeof extRaw === "string"
      ? [extRaw]
      : Array.isArray(extRaw)
        ? extRaw.filter((entry): entry is string => typeof entry === "string")
        : [];
  const checks: Array<FIO<NoSuchElementError, TraceMap>> = [];
  for (const extPath of [...extList].reverse()) {
    const resolved = resolveRelativePath(dir, extPath);
    for (const candidate of tsConfigCandidates(resolved)) {
      checks.push(readTraceMapFromTsConfigChain(candidate, readFile, visited));
    }
    checks.push(readTraceMapFile(resolveRelativePath(dirname(resolved), "tsplus.config.json"), readFile));
  }
  const [first, ...rest] = checks;
  if (first === undefined) {
    return IO.failNow(new NoSuchElementError("No extends in tsconfig"));
  }
  return IO.firstSuccess([first, ...rest]);
}

function checkReferencedTsConfigs(
  json: Record<string, unknown>,
  dir: string,
  readFile: FileReader,
): FIO<NoSuchElementError, TraceMap> {
  const refs = json.references;
  if (!Array.isArray(refs)) {
    return IO.failNow(new NoSuchElementError("No references in tsconfig"));
  }
  const checks: Array<FIO<NoSuchElementError, TraceMap>> = [];
  for (const ref of refs) {
    if (!isObject(ref) || typeof (ref as Record<string, unknown>).path !== "string") {
      continue;
    }
    const refPath = resolveRelativePath(dir, (ref as { path: string }).path);
    if (refPath.endsWith(".json")) {
      checks.push(readTraceMapFromTsConfigChain(refPath, readFile));
      continue;
    }
    for (const candidate of TSCONFIG_CANDIDATES) {
      checks.push(readTraceMapFromTsConfigChain(resolveRelativePath(refPath, candidate), readFile));
    }
  }
  const [first, ...rest] = checks;
  if (first === undefined) {
    return IO.failNow(new NoSuchElementError("No referenced traceMap"));
  }
  return IO.firstSuccess([first, ...rest]);
}

function findTraceMapInDir(dir: string, readFile: FileReader): FIO<NoSuchElementError, TraceMap> {
  const candidates: ReadonlyNonEmptyArray<FIO<NoSuchElementError, TraceMap>> = [
    readTraceMapFile(resolveRelativePath(dir, "tsplus.config.json"), readFile),
    ...TSCONFIG_CANDIDATES.map((candidate) => {
      const tsConfigPath = resolveRelativePath(dir, candidate);
      return readJsonFile(tsConfigPath, readFile).flatMap((json) =>
        readTsPlusConfigFromJson(json, dir, readFile)
          .orElse(checkExtendedTsConfig(json, dir, readFile))
          .orElse(checkReferencedTsConfigs(json, dir, readFile)),
      );
    }),
  ];
  return IO.firstSuccess(candidates);
}

function discoverTraceMap(baseDir: string, readFile: FileReader): UIO<Maybe<TraceMap>> {
  const useCache = readFile === defaultFileReader;
  const cacheKey = stripTrailingSlashes(baseDir);
  return IO.defer(() => {
    if (useCache && traceMapCache.has(cacheKey)) {
      const cached = traceMapCache.get(cacheKey);
      return IO.succeedNow(cached !== null && cached !== undefined ? Just(cached) : Nothing<TraceMap>());
    }
    const [firstDir, ...restDirs] = parentDirs(baseDir);
    if (firstDir === undefined) {
      return IO.succeedNow(Nothing<TraceMap>());
    }
    return IO.firstSuccess([
      findTraceMapInDir(firstDir, readFile),
      ...restDirs.map((dir) => findTraceMapInDir(dir, readFile)),
    ]).maybe.tap((found) =>
      IO.succeed(() => {
        if (useCache) {
          traceMapCache.set(cacheKey, found.getOrElse(null));
        }
      }),
    );
  });
}

function escapeRegexLiteral(text: string): string {
  return text.replace(REGEX_META_REGEX, "\\$&");
}

function unescapeLiteral(text: string): string {
  return text.replace(/\\(.)/g, "$1");
}

function parsePatternTokens(pattern: string): ReadonlyArray<PatternToken> {
  const inner = pattern.replace(/^\^/, "").replace(/\$$/, "");
  const tokens: Array<PatternToken> = [];
  let literal    = "";
  let groupIndex = 0;
  let i          = 0;

  const flushLiteral = () => {
    if (literal.length > 0) {
      tokens.push({ kind: "literal", value: unescapeLiteral(literal) });
      literal = "";
    }
  };

  while (i < inner.length) {
    const ch = inner[i]!;
    if (ch === "\\" && i + 1 < inner.length) {
      literal += ch + inner[i + 1]!;
      i       += 2;
      continue;
    }
    if (ch === "[") {
      const start = i;
      i++;
      while (i < inner.length) {
        if (inner[i] === "\\" && i + 1 < inner.length) {
          i += 2;
          continue;
        }
        if (inner[i] === "]") {
          i++;
          break;
        }
        i++;
      }
      literal += inner.slice(start, i);
      continue;
    }
    if (ch === "(") {
      const isNonCapturing = inner[i + 1] === "?" && inner[i + 2] === ":";
      let depth            = 1;
      const bodyStart      = isNonCapturing ? i + 3 : i + 1;
      let j                = bodyStart;
      while (j < inner.length && depth > 0) {
        if (inner[j] === "\\" && j + 1 < inner.length) {
          j += 2;
          continue;
        }
        if (inner[j] === "[") {
          j++;
          while (j < inner.length) {
            if (inner[j] === "\\" && j + 1 < inner.length) {
              j += 2;
              continue;
            }
            if (inner[j] === "]") {
              j++;
              break;
            }
            j++;
          }
          continue;
        }
        if (inner[j] === "(") {
          depth++;
        } else if (inner[j] === ")") {
          depth--;
        }
        j++;
      }
      const body = inner.slice(bodyStart, j - 1);
      if (!isNonCapturing) {
        flushLiteral();
        groupIndex++;
        tokens.push({ kind: "group", index: groupIndex, body });
      } else {
        literal += body;
      }
      i = j;
      continue;
    }
    literal += ch;
    i++;
  }

  flushLiteral();
  return tokens;
}

function invertTraceRule(fileName: string, pattern: string, replacement: string, baseDir: string): string | undefined {
  const tokens = parsePatternTokens(pattern);
  const groups = new Map<number, string>();
  for (const token of tokens) {
    if (token.kind === "group") {
      groups.set(token.index, token.body);
    }
  }

  const capturedOrder: Array<number> = [];
  let inverseSource                  = "";
  let cursor                         = 0;
  PLACEHOLDER_REGEX.lastIndex        = 0;
  let placeholderMatch: RegExpExecArray | null;

  while ((placeholderMatch = PLACEHOLDER_REGEX.exec(replacement)) !== null) {
    inverseSource += escapeRegexLiteral(replacement.slice(cursor, placeholderMatch.index));
    const idx      = Number(placeholderMatch[1]!);
    const body     = groups.get(idx);
    if (body === undefined) {
      return undefined;
    }
    capturedOrder.push(idx);
    inverseSource += `(${body})`;
    cursor         = placeholderMatch.index + placeholderMatch[0].length;
  }
  inverseSource += escapeRegexLiteral(replacement.slice(cursor));

  let match: RegExpMatchArray | null;
  try {
    match = fileName.match(new RegExp(`^${inverseSource}$`));
  } catch {
    return undefined;
  }
  if (match === null) {
    return undefined;
  }

  const bindings = new Map<number, string>();
  capturedOrder.forEach((groupIdx, pos) => {
    bindings.set(groupIdx, match![pos + 1] ?? "");
  });

  const firstToken        = tokens[0];
  const hasLeadingUnbound = firstToken !== undefined && firstToken.kind === "group" && !bindings.has(firstToken.index);
  const remainingTokens   = hasLeadingUnbound ? tokens.slice(1) : tokens;
  let reconstructed       = "";

  for (const token of remainingTokens) {
    if (token.kind === "literal") {
      reconstructed += token.value;
    } else {
      reconstructed += bindings.get(token.index) ?? "";
    }
  }

  if (!hasLeadingUnbound) {
    return isAbsolutePath(reconstructed) ? reconstructed : resolveRelativePath(baseDir, reconstructed);
  }

  const normBase     = stripTrailingSlashes(baseDir);
  const firstLiteral = remainingTokens.find(
    (t): t is { readonly kind: "literal"; readonly value: string } => t.kind === "literal",
  );
  const baseWithSlash = `${normBase}/`;
  const anchorIndex   = firstLiteral !== undefined ? baseWithSlash.lastIndexOf(firstLiteral.value) : -1;
  const rootDir       = anchorIndex !== -1 ? normBase.slice(0, anchorIndex) : normBase;
  return `${rootDir}${reconstructed}`;
}

export function resolveTracePath(fileName: string, options?: ResolveTracePathOptions): UIO<Maybe<string>> {
  if (isAbsolutePath(fileName)) {
    return IO.succeedNow(Just(fileName));
  }
  const readFile    = options?.readFile ?? defaultFileReader;
  const baseDirIO   = options?.cwd !== undefined ? IO.succeedNow(Just(options.cwd)) : getProcessCwd;
  const traceMapFor = (baseDir: string) =>
    options?.traceMap !== undefined ? IO.succeedNow(Just(options.traceMap)) : discoverTraceMap(baseDir, readFile);
  return baseDirIO.flatMap((maybeBaseDir) =>
    maybeBaseDir.match(
      () => IO.succeedNow(Nothing<string>()),
      (baseDir) =>
        traceMapFor(baseDir).map((maybeTraceMap) => {
          if (maybeTraceMap.isJust()) {
            for (const [pattern, replacement] of Object.entries(maybeTraceMap.value)) {
              const resolved = invertTraceRule(fileName, pattern, replacement, baseDir);
              if (resolved !== undefined) {
                return Just(resolved);
              }
            }
          }
          return Just(resolveRelativePath(baseDir, fileName));
        }),
    ),
  );
}

function buildSnippetDoc(header: ShowDoc, location: TraceElement, content: string, contextLines?: number): ShowDoc {
  if (location._tag === "NoLocation") {
    return header;
  }
  const lines = content.split(/\r?\n/);
  if (!Number.isInteger(location.lineNumber) || location.lineNumber < 1 || location.lineNumber > lines.length) {
    return header;
  }
  const radius                       = Math.max(0, contextLines ?? 2);
  const startLine                    = Math.max(1, location.lineNumber - radius);
  const endLine                      = Math.min(lines.length, location.lineNumber + radius);
  const gutterWidth                  = String(endLine).length;
  const snippetLines: Array<ShowDoc> = [header];

  for (let ln = startLine; ln <= endLine; ln++) {
    const lineText  = lines[ln - 1] ?? "";
    const lineNum   = String(ln).padStart(gutterWidth, " ");
    const isFailing = ln === location.lineNumber;
    const prefix    = isFailing ? ShowDoc.styled("> ", "error") : ShowDoc.text("  ");
    snippetLines.push(
      ShowDoc.concat(prefix, ShowDoc.styled(lineNum, "dim"), ShowDoc.styled(" | ", "dim"), ShowDoc.text(lineText)),
    );
    if (
      isFailing &&
      Number.isInteger(location.columnNumber) &&
      location.columnNumber >= 1 &&
      location.columnNumber <= lineText.length + 1
    ) {
      snippetLines.push(
        ShowDoc.concat(
          ShowDoc.text("  "),
          ShowDoc.styled(`${" ".repeat(gutterWidth)} | `, "dim"),
          ShowDoc.text(" ".repeat(location.columnNumber - 1)),
          ShowDoc.styled("^", "error"),
        ),
      );
    }
  }

  return ShowDoc.lines(snippetLines);
}

export function renderSourceLocation(location: TraceElement, options?: SourceSnippetOptions): UIO<Maybe<ShowDoc>> {
  if (location._tag === "NoLocation") {
    return IO.succeedNow(Nothing());
  }
  const header   = ShowDoc.styled(`${location.fileName}:${location.lineNumber}:${location.columnNumber}`, "dim");
  const readFile = options?.readFile ?? defaultFileReader;
  return resolveTracePath(location.fileName, options).flatMap((maybeResolved) =>
    maybeResolved.match(
      () => IO.succeedNow(Just(header)),
      (resolved) =>
        safeRead(readFile, resolved).map((maybeContent) =>
          maybeContent.match(
            () => Just(header),
            (content) => Just(buildSnippetDoc(header, location, content, options?.contextLines)),
          ),
        ),
    ),
  );
}

export function resolveSourceSnippets(
  locations: Iterable<TraceElement>,
  options?: SourceSnippetOptions,
): UIO<ReadonlyMap<string, ShowDoc>> {
  const unique: Array<TraceElement> = [];
  const seen = new Set<string>();
  for (const loc of locations) {
    if (loc._tag !== "SourceLocation") {
      continue;
    }
    const key = loc.show;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(loc);
  }
  return IO.defer(() => {
    const result = new Map<string, ShowDoc>();
    const step   = (index: number): UIO<ReadonlyMap<string, ShowDoc>> => {
      if (index >= unique.length) {
        return IO.succeedNow(result);
      }
      const loc = unique[index]!;
      return renderSourceLocation(loc, options).flatMap((maybeDoc) => {
        if (maybeDoc.isJust()) {
          result.set(loc.show, maybeDoc.value);
        }
        return step(index + 1);
      });
    };
    return step(0);
  });
}
