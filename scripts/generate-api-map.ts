/**
 * Generates the CSV map of the ClickUp API catalog (`api/mapa-YYYY-MM-DD.csv`).
 *
 * Reads `src/api/catalog.json` and writes one row per operation, sorted in
 * ASCII order by version, official group, route and HTTP method, preserving
 * the columns used to relate catalog operations to dedicated commands and
 * candidate skill modules.
 *
 * Usage:
 *
 *   bun run scripts/generate-api-map.ts                          # write default map
 *   bun run scripts/generate-api-map.ts --output api/mapa.csv    # write to a custom path
 *   bun run scripts/generate-api-map.ts --check                  # fail when the map is stale
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ApiOperation } from "../src/api/catalog.ts";

/** Default map file path relative to the repository root. */
export const DEFAULT_MAP_FILE = join("api", "mapa-2026-12-21.csv");

/** CSV header row matching the established catalog map format. */
export const MAP_HEADERS = [
  "Versão",
  "Grupo oficial",
  "Método",
  "Rota",
  "operationId",
  "Chamada pelo catálogo (acrescentar parâmetros)",
  "Tool MCP",
  "Comando dedicado relacionado (quando houver)",
  "Somente leitura no catálogo",
  "Obsoleto no OpenAPI",
  "Módulo candidato a skill",
  "Referência oficial",
] as const;

/** Dedicated CLI commands related to specific catalog operations. */
export const DEDICATED_COMMANDS: Readonly<Record<string, string>> = {
  GetAuthorizedUser: "whoami",
  GetTaskComments: "comment list",
  CreateTaskComment: "comment create",
  GetFolders: "folder list",
  GetLists: "list list --folder",
  GetList: "list get",
  RemoveTaskFromList: "sprint remove-task",
  AddTaskToList: "sprint add-task",
  GetFolderlessLists: "list list --space",
  GetSpaces: "space list",
  GetSpaceTags: "tag list",
  CreateSpaceTag: "tag create",
  DeleteSpaceTag: "tag delete",
  EditSpaceTag: "tag update",
  RemoveTagFromTask: "task remove-tag",
  AddTagToTask: "task add-tag",
  CreateChecklistItem: "checklist item-create",
  EditChecklistItem: "checklist set",
  CreateChecklist: "checklist create",
  GetTasks: "task list",
  CreateTask: "task create",
  DeleteTask: "task delete",
  GetTask: "task get",
  UpdateTask: "task update",
  GetFilteredTeamTasks: "task search",
  StartatimeEntry: "time start",
  Getrunningtimeentry: "time current",
  StopatimeEntry: "time stop",
  GetAuthorizedTeams: "workspace list",
  searchDocsPublic: "doc list",
  createDocPublic: "doc create",
  getDocPublic: "doc get",
  getDocPageListingPublic: "doc page tree",
  getDocPagesPublic: "doc page list",
  createPagePublic: "doc page create",
  getPagePublic: "doc page get",
  editPagePublic: "doc page update",
};

/** Candidate skill module overrides keyed by operationId. */
const SKILL_MODULE_BY_OPERATION: Readonly<Record<string, string>> = {
  GetFolder: "Reorganização da hierarquia",
  MoveFolder: "Reorganização da hierarquia",
  GetFolders: "Reorganização da hierarquia",
  CreateFolderFromTemplate: "Criação a partir de templates",
  CreateFolderListFromTemplate: "Criação a partir de templates",
  GetList: "Reorganização da hierarquia",
  CreateSpaceListFromTemplate: "Criação a partir de templates",
  GetTasks: "Reorganização da hierarquia",
  CreateTaskFromTemplate: "Criação a partir de templates",
  "GetBulkTasks'TimeinStatus": "Relatórios de fluxo",
  "GetTask'sTimeinStatus": "Relatórios de fluxo",
  StartatimeEntry: "",
  Getrunningtimeentry: "",
  StopatimeEntry: "",
  moveTask: "Reorganização da hierarquia",
  getTimeEstimatesByUser: "Estimativas por responsável",
  updateTimeEstimatesByUser: "Estimativas por responsável",
  replaceTimeEstimatesByUser: "Estimativas por responsável",
};

/** Candidate skill module defaults keyed by official OpenAPI group name. */
const SKILL_MODULE_BY_GROUP: Readonly<Record<string, string>> = {
  "AI Credit Usage": "Uso de créditos de IA",
  "AI Skills": "AI Skills",
  Acls: "Acessos",
  Attachments: "Anexos",
  "Audit Logs": "Auditoria",
  Auditlogs: "Auditoria",
  Chat: "Chat",
  "Custom Fields": "Campos personalizados",
  "Custom Task Types": "Campos personalizados",
  Docs: "Docs e páginas",
  Goals: "Metas e resultados-chave",
  Guests: "Acessos",
  Members: "Acessos",
  "People Fields": "Campos de pessoas",
  "Personal Priorities": "Prioridades pessoais",
  "Privacy and Access": "Acessos",
  Roles: "Acessos",
  "Shared Hierarchy": "Acessos",
  "Task Relationships": "Dependências e vínculos",
  Templates: "Criação a partir de templates",
  "Time Tracking": "Relatórios de horas",
  "User Groups": "Acessos",
  Users: "Acessos",
  Views: "Views",
  Webhooks: "Webhooks",
};

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function escapeCsv(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

/** Resolves the candidate skill module for a catalog operation. */
export function skillModuleFor(operation: Pick<ApiOperation, "id" | "group">): string {
  if (Object.hasOwn(SKILL_MODULE_BY_OPERATION, operation.id)) {
    return SKILL_MODULE_BY_OPERATION[operation.id] ?? "";
  }
  return SKILL_MODULE_BY_GROUP[operation.group] ?? "";
}

/** Builds the CSV map string from a list of catalog operations. */
export function buildApiMapCsv(operations: readonly ApiOperation[]): string {
  const rows = operations.map((op) => ({
    version: op.version,
    group: op.group,
    method: op.method,
    route: `/api/${op.version}${op.path}`,
    cells: [
      op.version,
      op.group,
      op.method,
      `/api/${op.version}${op.path}`,
      op.id,
      `clickupfy api call ${op.cli}`,
      op.tool,
      DEDICATED_COMMANDS[op.id] ?? "",
      op.readOnly ? "sim" : "não",
      op.deprecated ? "sim" : "não",
      skillModuleFor(op),
      op.documentation.replaceAll("'", ""),
    ],
  }));

  rows.sort(
    (a, b) =>
      compareAscii(a.version, b.version) ||
      compareAscii(a.group, b.group) ||
      compareAscii(a.route, b.route) ||
      compareAscii(a.method, b.method),
  );

  return `${[MAP_HEADERS.join(","), ...rows.map((row) => row.cells.map(escapeCsv).join(","))].join("\n")}\n`;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const check = process.argv.includes("--check");
  const outIndex = process.argv.indexOf("--output");
  const outputPath = outIndex >= 0 && process.argv[outIndex + 1] ? resolve(root, process.argv[outIndex + 1]!) : join(root, DEFAULT_MAP_FILE);
  const catalog = JSON.parse(readFileSync(join(root, "src", "api", "catalog.json"), "utf8")) as {
    operations: ApiOperation[];
  };
  const csv = buildApiMapCsv(catalog.operations);

  if (check) {
    let current = "";
    try {
      current = readFileSync(outputPath, "utf8");
    } catch {
      // Missing map file counts as stale.
    }
    if (current !== csv) {
      console.error(`✗ ${outputPath} is stale. Run bun run scripts/generate-api-map.ts.`);
      process.exit(1);
    }
    console.log(`✓ ${catalog.operations.length} rows in ${outputPath}.`);
  } else {
    writeFileSync(outputPath, csv);
    console.log(`Wrote ${catalog.operations.length} rows to ${outputPath}.`);
  }
}
