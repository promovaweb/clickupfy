/**
 * Compares the frozen ClickUp OpenAPI specifications in `api/v2.json` and
 * `api/v3.json` against the official published specifications.
 *
 * Downloads the published v2 JSON and v3 YAML specifications into memory
 * without touching `api/`, resolves local `$ref` pointers and reports added,
 * removed, renamed and changed operations per version.
 *
 * Usage:
 *
 *   bun run api:drift
 *   bun run api:drift -- --json
 *   bun run api:drift -- --strict
 *   bun run api:drift -- --output drift-report.md
 *
 * Exit codes:
 *   0  no drift detected (description-only changes ignored unless `--strict`)
 *   1  drift detected
 *   2  specification download, parse or CLI argument error
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { API_SOURCES, HTTP_METHODS, type ApiVersion } from "./api-sources.ts";

/** Generic JSON-compatible OpenAPI object. */
export type OpenApiSpec = Record<string, unknown>;

/** Pair of OpenAPI specifications keyed by API version. */
export interface SpecPair {
  v2: OpenApiSpec;
  v3: OpenApiSpec;
}

/** Summary of an OpenAPI operation parameter. */
export interface ParameterRef {
  name: string;
  in: string;
  required: boolean;
}

/** Newly added operation in the remote specification. */
export interface AddedOperation {
  method: string;
  path: string;
  operationId: string;
  summary: string;
}

/** Operation present locally but absent from the remote specification. */
export interface RemovedOperation {
  method: string;
  path: string;
  operationId: string;
}

/** Operation whose path parameter names changed while keeping method and operationId. */
export interface RenamedOperation {
  method: string;
  fromPath: string;
  toPath: string;
  operationId: string;
  summary: string;
}

/** Operation present in both specifications with one or more differences. */
export interface ChangedOperation {
  method: string;
  path: string;
  operationId: string;
  descriptionOnly: boolean;
  changedFields: string[];
  parametersAdded: ParameterRef[];
  parametersRemoved: ParameterRef[];
  bodyPropertiesAdded: string[];
  bodyPropertiesRemoved: string[];
}

/** Drift comparison result for a single API version. */
export interface VersionDrift {
  version: ApiVersion;
  sourceUrl: string;
  localCount: number;
  remoteCount: number;
  added: AddedOperation[];
  removed: RemovedOperation[];
  renamed: RenamedOperation[];
  changed: ChangedOperation[];
}

/** Full drift comparison report across all tracked API versions. */
export interface DriftReport {
  generatedAt: string;
  strict: boolean;
  hasDrift: boolean;
  summary: {
    added: number;
    removed: number;
    renamed: number;
    changed: number;
    descriptionOnly: number;
  };
  versions: Record<ApiVersion, VersionDrift>;
}

/** Options accepted by `compareOpenApiSpecs`. */
export interface CompareOptions {
  strict?: boolean;
  generatedAt?: string;
}

/** Parsed CLI options for the drift script. */
export interface DriftCliOptions {
  json: boolean;
  strict: boolean;
  output?: string;
}

interface IndexedOperation {
  method: string;
  path: string;
  operationId: string;
  summary: string;
  raw: Record<string, unknown>;
  pathParameters: unknown[];
}

const TEXT_ONLY_KEYS = new Set(["summary", "description", "example", "examples", "externalDocs"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses raw OpenAPI text in JSON or YAML format and validates that it
 * contains a `paths` object.
 */
export function parseOpenApiText(raw: string, sourceHint: string): OpenApiSpec {
  const isYaml = /\.ya?ml(?:$|\?)/i.test(sourceHint);
  let parsed: unknown;
  try {
    parsed = isYaml ? Bun.YAML.parse(raw) : JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse ${sourceHint}: ${message}`);
  }
  if (!isRecord(parsed) || !isRecord(parsed.paths)) {
    throw new Error(`Invalid OpenAPI document from ${sourceHint}: missing paths object.`);
  }
  return parsed;
}

/**
 * Resolves local `#/...` JSON Pointer references recursively while breaking
 * circular references deterministically.
 */
export function dereference(value: unknown, spec: OpenApiSpec, chain: string[] = []): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => dereference(item, spec, chain));
  }
  if (!isRecord(value)) {
    return value;
  }
  if (typeof value.$ref === "string" && value.$ref.startsWith("#/")) {
    const ref = value.$ref;
    if (chain.includes(ref)) {
      return { $circularRef: ref };
    }
    const segments = ref
      .slice(2)
      .split("/")
      .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"));
    let target: unknown = spec;
    for (const segment of segments) {
      if (!isRecord(target) && !Array.isArray(target)) {
        target = undefined;
        break;
      }
      target = (target as Record<string, unknown>)[segment];
    }
    if (target === undefined) {
      return { $unresolvedRef: ref };
    }
    const { $ref: _ignored, ...rest } = value;
    const merged = isRecord(target) ? { ...target, ...rest } : target;
    return dereference(merged, spec, [...chain, ref]);
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) {
      result[key] = dereference(item, spec, chain);
    }
  }
  return result;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (!isRecord(value)) {
    return value;
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    const item = value[key];
    if (item !== undefined) {
      sorted[key] = canonicalize(item);
    }
  }
  return sorted;
}

function canonicalEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function stripTextAndResponses(value: unknown, isTopLevelOperation = false): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripTextAndResponses(item, false));
  }
  if (!isRecord(value)) {
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    if (isTopLevelOperation && key === "responses") continue;
    if (TEXT_ONLY_KEYS.has(key)) continue;
    result[key] = stripTextAndResponses(item, false);
  }
  return result;
}

function normalizePathTemplate(path: string): string {
  return path.replace(/\{[^}]+\}/g, "{}");
}

function indexOperations(spec: OpenApiSpec): Map<string, IndexedOperation> {
  const paths = isRecord(spec.paths) ? spec.paths : {};
  const map = new Map<string, IndexedOperation>();

  for (const [path, pathItem] of Object.entries(paths)) {
    if (!isRecord(pathItem)) continue;
    const pathParameters = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];
    for (const method of HTTP_METHODS) {
      const op = pathItem[method];
      if (!isRecord(op)) continue;
      const upperMethod = method.toUpperCase();
      const key = `${upperMethod} ${path}`;
      map.set(key, {
        method: upperMethod,
        path,
        operationId: typeof op.operationId === "string" ? op.operationId : "",
        summary: typeof op.summary === "string" ? op.summary : "",
        raw: op,
        pathParameters,
      });
    }
  }
  return map;
}

function buildResolvedOperation(entry: IndexedOperation, spec: OpenApiSpec): Record<string, unknown> {
  const resolved = dereference(entry.raw, spec) as Record<string, unknown>;
  const mergedParams = new Map<string, Record<string, unknown>>();
  const rawParams = [...entry.pathParameters, ...(Array.isArray(entry.raw.parameters) ? entry.raw.parameters : [])];

  for (const rawParam of rawParams) {
    const param = dereference(rawParam, spec);
    if (!isRecord(param)) continue;
    const paramIn = typeof param.in === "string" ? param.in : "";
    const paramName = typeof param.name === "string" ? param.name : "";
    mergedParams.set(`${paramIn}:${paramName}`, param);
  }

  const orderedParams = [...mergedParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, param]) => param);

  if (orderedParams.length > 0 || "parameters" in resolved) {
    return { ...resolved, parameters: orderedParams };
  }
  return resolved;
}

function extractParameters(resolvedOp: Record<string, unknown>): Map<string, ParameterRef> {
  const map = new Map<string, ParameterRef>();
  const params = Array.isArray(resolvedOp.parameters) ? resolvedOp.parameters : [];
  for (const item of params) {
    if (!isRecord(item)) continue;
    const name = typeof item.name === "string" ? item.name : "";
    const location = typeof item.in === "string" ? item.in : "";
    if (!name) continue;
    map.set(`${location}:${name}`, {
      name,
      in: location,
      required: item.required === true,
    });
  }
  return map;
}

function collectSchemaProperties(schema: unknown, target: Set<string>): void {
  if (!isRecord(schema)) return;
  if (isRecord(schema.properties)) {
    for (const propName of Object.keys(schema.properties)) {
      target.add(propName);
    }
  }
  for (const compositeKey of ["allOf", "oneOf", "anyOf"] as const) {
    const branches = schema[compositeKey];
    if (Array.isArray(branches)) {
      for (const branch of branches) {
        collectSchemaProperties(branch, target);
      }
    }
  }
}

function extractBodyProperties(resolvedOp: Record<string, unknown>): Set<string> {
  const props = new Set<string>();
  const requestBody = resolvedOp.requestBody;
  if (!isRecord(requestBody) || !isRecord(requestBody.content)) {
    return props;
  }
  for (const mediaType of Object.values(requestBody.content)) {
    if (!isRecord(mediaType)) continue;
    collectSchemaProperties(mediaType.schema, props);
  }
  return props;
}

function compareVersion(version: ApiVersion, localSpec: OpenApiSpec, remoteSpec: OpenApiSpec): VersionDrift {
  const localOps = indexOperations(localSpec);
  const remoteOps = indexOperations(remoteSpec);

  const rawAddedKeys = [...remoteOps.keys()].filter((key) => !localOps.has(key)).sort();
  const rawRemovedKeys = [...localOps.keys()].filter((key) => !remoteOps.has(key)).sort();
  const commonKeys = [...remoteOps.keys()].filter((key) => localOps.has(key)).sort();

  const renamed: RenamedOperation[] = [];
  const matchedAdded = new Set<string>();
  const matchedRemoved = new Set<string>();

  for (const removedKey of rawRemovedKeys) {
    const oldOp = localOps.get(removedKey);
    if (!oldOp || !oldOp.operationId) continue;
    const oldTemplate = normalizePathTemplate(oldOp.path);
    const matchKey = rawAddedKeys.find((addedKey) => {
      if (matchedAdded.has(addedKey)) return false;
      const newOp = remoteOps.get(addedKey);
      if (!newOp) return false;
      return (
        newOp.method === oldOp.method &&
        newOp.operationId === oldOp.operationId &&
        normalizePathTemplate(newOp.path) === oldTemplate
      );
    });
    if (matchKey) {
      const newOp = remoteOps.get(matchKey)!;
      matchedRemoved.add(removedKey);
      matchedAdded.add(matchKey);
      renamed.push({
        method: newOp.method,
        fromPath: oldOp.path,
        toPath: newOp.path,
        operationId: newOp.operationId,
        summary: newOp.summary,
      });
    }
  }

  const added: AddedOperation[] = rawAddedKeys
    .filter((key) => !matchedAdded.has(key))
    .map((key) => {
      const op = remoteOps.get(key)!;
      return {
        method: op.method,
        path: op.path,
        operationId: op.operationId,
        summary: op.summary,
      };
    });

  const removed: RemovedOperation[] = rawRemovedKeys
    .filter((key) => !matchedRemoved.has(key))
    .map((key) => {
      const op = localOps.get(key)!;
      return {
        method: op.method,
        path: op.path,
        operationId: op.operationId,
      };
    });

  const changed: ChangedOperation[] = [];
  for (const key of commonKeys) {
    const localOp = localOps.get(key)!;
    const remoteOp = remoteOps.get(key)!;
    const resolvedLocal = buildResolvedOperation(localOp, localSpec);
    const resolvedRemote = buildResolvedOperation(remoteOp, remoteSpec);

    if (canonicalEqual(resolvedLocal, resolvedRemote)) {
      continue;
    }

    const fieldSet = new Set([...Object.keys(resolvedLocal), ...Object.keys(resolvedRemote)]);
    const changedFields = [...fieldSet]
      .filter((field) => !canonicalEqual(resolvedLocal[field], resolvedRemote[field]))
      .sort();

    const localParams = extractParameters(resolvedLocal);
    const remoteParams = extractParameters(resolvedRemote);
    const parametersAdded = [...remoteParams.entries()]
      .filter(([paramKey]) => !localParams.has(paramKey))
      .map(([, param]) => param)
      .sort((a, b) => `${a.in}:${a.name}`.localeCompare(`${b.in}:${b.name}`));
    const parametersRemoved = [...localParams.entries()]
      .filter(([paramKey]) => !remoteParams.has(paramKey))
      .map(([, param]) => param)
      .sort((a, b) => `${a.in}:${a.name}`.localeCompare(`${b.in}:${b.name}`));

    const localBodyProps = extractBodyProperties(resolvedLocal);
    const remoteBodyProps = extractBodyProperties(resolvedRemote);
    const bodyPropertiesAdded = [...remoteBodyProps].filter((prop) => !localBodyProps.has(prop)).sort();
    const bodyPropertiesRemoved = [...localBodyProps].filter((prop) => !remoteBodyProps.has(prop)).sort();

    const descriptionOnly = canonicalEqual(
      stripTextAndResponses(resolvedLocal, true),
      stripTextAndResponses(resolvedRemote, true),
    );

    changed.push({
      method: remoteOp.method,
      path: remoteOp.path,
      operationId: remoteOp.operationId || localOp.operationId,
      descriptionOnly,
      changedFields,
      parametersAdded,
      parametersRemoved,
      bodyPropertiesAdded,
      bodyPropertiesRemoved,
    });
  }

  return {
    version,
    sourceUrl: API_SOURCES[version],
    localCount: localOps.size,
    remoteCount: remoteOps.size,
    added,
    removed,
    renamed,
    changed,
  };
}

/**
 * Compares local and remote ClickUp OpenAPI specifications (v2 and v3) and
 * returns a structured drift report without performing any I/O.
 */
export function compareOpenApiSpecs(
  localSpecs: SpecPair,
  remoteSpecs: SpecPair,
  options: CompareOptions = {},
): DriftReport {
  const strict = options.strict === true;
  const generatedAt = options.generatedAt ?? new Date().toISOString();

  const versions: Record<ApiVersion, VersionDrift> = {
    v2: compareVersion("v2", localSpecs.v2, remoteSpecs.v2),
    v3: compareVersion("v3", localSpecs.v3, remoteSpecs.v3),
  };

  let added = 0;
  let removed = 0;
  let renamed = 0;
  let changed = 0;
  let descriptionOnly = 0;

  for (const version of Object.values(versions)) {
    added += version.added.length;
    removed += version.removed.length;
    renamed += version.renamed.length;
    for (const item of version.changed) {
      if (item.descriptionOnly) {
        descriptionOnly += 1;
      } else {
        changed += 1;
      }
    }
  }

  const structuralDrift = added + removed + renamed + changed > 0;
  const hasDrift = strict ? structuralDrift || descriptionOnly > 0 : structuralDrift;

  return {
    generatedAt,
    strict,
    hasDrift,
    summary: {
      added,
      removed,
      renamed,
      changed,
      descriptionOnly,
    },
    versions,
  };
}

function formatParam(param: ParameterRef): string {
  const req = param.required ? ", required" : "";
  return `\`${param.name}\` (${param.in}${req})`;
}

/**
 * Renders a `DriftReport` as a Markdown document suitable for terminal output
 * or a GitHub issue body.
 */
export function renderDriftMarkdown(report: DriftReport): string {
  const lines: string[] = [];
  const statusLabel = report.hasDrift ? "Drift detected" : "No drift detected";

  lines.push("# ClickUp API drift report");
  lines.push("");
  lines.push(`- Status: **${statusLabel}**${report.strict ? " (strict mode)" : ""}`);
  lines.push(`- Checked at: \`${report.generatedAt}\``);
  lines.push(
    `- Summary: ${report.summary.added} added, ${report.summary.removed} removed, ${report.summary.renamed} renamed, ${report.summary.changed} changed, ${report.summary.descriptionOnly} description only`,
  );
  lines.push("");

  for (const versionKey of ["v2", "v3"] as const) {
    const version = report.versions[versionKey];
    const structuralChanged = version.changed.filter((item) => !item.descriptionOnly);
    const descriptionChanged = version.changed.filter((item) => item.descriptionOnly);

    lines.push(`## API ${version.version}`);
    lines.push("");
    lines.push(
      `Operations: ${version.localCount} local, ${version.remoteCount} remote ([spec](${version.sourceUrl})).`,
    );
    lines.push("");

    const hasAnyDiff =
      version.added.length > 0 ||
      version.removed.length > 0 ||
      version.renamed.length > 0 ||
      version.changed.length > 0;

    if (!hasAnyDiff) {
      lines.push("No differences detected.");
      lines.push("");
      continue;
    }

    if (version.added.length > 0) {
      lines.push(`### Added (${version.added.length})`);
      lines.push("");
      for (const op of version.added) {
        const idPart = op.operationId ? ` (\`${op.operationId}\`)` : "";
        const summaryPart = op.summary ? `: ${op.summary}` : "";
        lines.push(`- \`${op.method} ${op.path}\`${idPart}${summaryPart}`);
      }
      lines.push("");
    }

    if (version.removed.length > 0) {
      lines.push(`### Removed (${version.removed.length})`);
      lines.push("");
      for (const op of version.removed) {
        const idPart = op.operationId ? ` (\`${op.operationId}\`)` : "";
        lines.push(`- \`${op.method} ${op.path}\`${idPart}`);
      }
      lines.push("");
    }

    if (version.renamed.length > 0) {
      lines.push(`### Renamed paths (${version.renamed.length})`);
      lines.push("");
      for (const op of version.renamed) {
        const idPart = op.operationId ? ` (\`${op.operationId}\`)` : "";
        lines.push(`- \`${op.method} ${op.fromPath}\` -> \`${op.toPath}\`${idPart}`);
      }
      lines.push("");
    }

    if (structuralChanged.length > 0) {
      lines.push(`### Changed (${structuralChanged.length})`);
      lines.push("");
      for (const op of structuralChanged) {
        const idPart = op.operationId ? ` (\`${op.operationId}\`)` : "";
        const details: string[] = [];
        if (op.parametersAdded.length > 0) {
          details.push(`params added: ${op.parametersAdded.map(formatParam).join(", ")}`);
        }
        if (op.parametersRemoved.length > 0) {
          details.push(`params removed: ${op.parametersRemoved.map(formatParam).join(", ")}`);
        }
        if (op.bodyPropertiesAdded.length > 0) {
          details.push(`body added: ${op.bodyPropertiesAdded.map((p) => `\`${p}\``).join(", ")}`);
        }
        if (op.bodyPropertiesRemoved.length > 0) {
          details.push(`body removed: ${op.bodyPropertiesRemoved.map((p) => `\`${p}\``).join(", ")}`);
        }
        if (details.length === 0) {
          details.push(`fields: ${op.changedFields.map((f) => `\`${f}\``).join(", ")}`);
        }
        lines.push(`- \`${op.method} ${op.path}\`${idPart}: ${details.join("; ")}`);
      }
      lines.push("");
    }

    if (descriptionChanged.length > 0) {
      lines.push(`### Description only (${descriptionChanged.length})`);
      lines.push("");
      for (const op of descriptionChanged) {
        const idPart = op.operationId ? ` (\`${op.operationId}\`)` : "";
        lines.push(
          `- \`${op.method} ${op.path}\`${idPart}: description only (${op.changedFields.join(", ")})`,
        );
      }
      lines.push("");
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * Parses CLI arguments for `scripts/check-api-drift.ts`.
 */
export function parseDriftArgs(argv: string[]): DriftCliOptions {
  const options: DriftCliOptions = {
    json: false,
    strict: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      options.json = true;
    } else if (arg === "--strict") {
      options.strict = true;
    } else if (arg === "--output") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("Option --output requires a file path.");
      }
      options.output = next;
      i += 1;
    } else if (arg?.startsWith("--output=")) {
      const value = arg.slice("--output=".length);
      if (!value) {
        throw new Error("Option --output requires a file path.");
      }
      options.output = value;
    } else if (arg === "--") {
      continue;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

async function fetchRemoteSpec(version: ApiVersion): Promise<OpenApiSpec> {
  const url = API_SOURCES[version];
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to fetch ${version} specification from ${url}: ${message}`);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${version} specification from ${url}`);
  }
  const raw = await response.text();
  return parseOpenApiText(raw, url);
}

function loadLocalSpec(root: string, version: ApiVersion): OpenApiSpec {
  const filePath = join(root, "api", `${version}.json`);
  const raw = readFileSync(filePath, "utf8");
  return parseOpenApiText(raw, filePath);
}

async function main(): Promise<void> {
  let options: DriftCliOptions;
  try {
    options = parseDriftArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }

  const root = resolve(import.meta.dir, "..");
  let localSpecs: SpecPair;
  let remoteSpecs: SpecPair;
  try {
    localSpecs = {
      v2: loadLocalSpec(root, "v2"),
      v3: loadLocalSpec(root, "v3"),
    };
    const [remoteV2, remoteV3] = await Promise.all([fetchRemoteSpec("v2"), fetchRemoteSpec("v3")]);
    remoteSpecs = { v2: remoteV2, v3: remoteV3 };
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }

  const report = compareOpenApiSpecs(localSpecs, remoteSpecs, { strict: options.strict });
  const rendered = options.json ? `${JSON.stringify(report, null, 2)}\n` : renderDriftMarkdown(report);

  if (options.output) {
    const target = resolve(options.output);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, rendered, "utf8");
  }

  process.stdout.write(rendered);
  process.exit(report.hasDrift ? 1 : 0);
}

if (import.meta.main) {
  await main();
}
