/**
 * Unit tests for `scripts/check-api-drift.ts` using local OpenAPI fixtures
 * without network calls.
 */
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
  compareOpenApiSpecs,
  parseDriftArgs,
  parseOpenApiText,
  renderDriftMarkdown,
  type OpenApiSpec,
} from "../scripts/check-api-drift.ts";

const root = resolve(import.meta.dir, "..");

function makeBaseV2(): OpenApiSpec {
  return {
    openapi: "3.0.0",
    components: {
      parameters: {
        TeamId: {
          name: "team_id",
          in: "path",
          required: true,
          schema: { type: "string" },
        },
      },
      schemas: {
        CommentBody: {
          type: "object",
          properties: {
            comment_text: { type: "string" },
            assignee: { type: "integer" },
          },
        },
      },
    },
    paths: {
      "/v2/task/{task_id}": {
        get: {
          operationId: "GetTask",
          summary: "Get task",
          description: "Returns a single task.",
          parameters: [
            { name: "task_id", in: "path", required: true, schema: { type: "string" } },
            { name: "include_subtasks", in: "query", required: false, schema: { type: "boolean" } },
          ],
          responses: { "200": { description: "OK" } },
        },
      },
      "/v2/task/{task_id}/comment": {
        post: {
          operationId: "CreateTaskComment",
          summary: "Create task comment",
          requestBody: {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CommentBody" },
              },
            },
          },
          responses: { "200": { description: "OK" } },
        },
      },
      "/v2/team/{team_id}/legacy": {
        parameters: [{ $ref: "#/components/parameters/TeamId" }],
        delete: {
          operationId: "DeleteLegacy",
          summary: "Delete legacy resource",
          responses: { "204": { description: "Deleted" } },
        },
      },
    },
  };
}

function makeBaseV3(): OpenApiSpec {
  return {
    openapi: "3.1.0",
    paths: {
      "/api/v3/workspaces/{workspace_id}/acl/{object_type}/{object_id}": {
        patch: {
          operationId: "publicPatchAcl",
          summary: "Update ACL",
          parameters: [
            { name: "workspace_id", in: "path", required: true, schema: { type: "string" } },
            { name: "object_type", in: "path", required: true, schema: { type: "string" } },
            { name: "object_id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/v3/workspaces/{workspace_id}/auditlogs": {
        post: {
          operationId: "queryAuditLog",
          summary: "Query audit logs",
          parameters: [{ name: "workspace_id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    filter: { type: "object" },
                    pagination: { type: "object" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "OK" } },
        },
      },
    },
  };
}

describe("api drift comparison", () => {
  test("reports no drift when v2 and v3 specifications match", () => {
    const localV2 = makeBaseV2();
    const localV3 = makeBaseV3();
    const remoteV3Yaml = `
openapi: "3.1.0"
paths:
  /api/v3/workspaces/{workspace_id}/auditlogs:
    post:
      responses:
        "200":
          description: OK
      requestBody:
        content:
          application/json:
            schema:
              properties:
                pagination:
                  type: object
                filter:
                  type: object
              type: object
      parameters:
        - schema:
            type: string
          required: true
          in: path
          name: workspace_id
      summary: Query audit logs
      operationId: queryAuditLog
  /api/v3/workspaces/{workspace_id}/acl/{object_type}/{object_id}:
    patch:
      operationId: publicPatchAcl
      summary: Update ACL
      parameters:
        - name: object_id
          in: path
          required: true
          schema:
            type: string
        - name: workspace_id
          in: path
          required: true
          schema:
            type: string
        - name: object_type
          in: path
          required: true
          schema:
            type: string
      responses:
        "200":
          description: OK
`;

    const remoteV3 = parseOpenApiText(remoteV3Yaml, "https://example.com/ClickUp_PUBLIC_API_V3.yaml");
    const report = compareOpenApiSpecs(
      { v2: localV2, v3: localV3 },
      { v2: structuredClone(localV2), v3: remoteV3 },
      { generatedAt: "2026-12-21T09:00:00.000Z" },
    );

    expect(report.hasDrift).toBe(false);
    expect(report.summary).toEqual({
      added: 0,
      removed: 0,
      renamed: 0,
      changed: 0,
      descriptionOnly: 0,
    });
    const markdown = renderDriftMarkdown(report);
    expect(markdown).toContain("No drift detected");
    expect(markdown).toContain("No differences detected.");
  });

  test("detects added, removed, renamed, parameter, body and description-only changes in v2 and v3", () => {
    const localV2 = makeBaseV2();
    const localV3 = makeBaseV3();

    const remoteV2 = structuredClone(localV2) as any;
    // Description-only change on GET /v2/task/{task_id}
    remoteV2.paths["/v2/task/{task_id}"].get.summary = "Get a task by ID";
    remoteV2.paths["/v2/task/{task_id}"].get.description = "Updated task description.";
    remoteV2.paths["/v2/task/{task_id}"].get.responses["200"].description = "Task response";
    // Body property added and removed via $ref on POST /v2/task/{task_id}/comment
    remoteV2.components.schemas.CommentBody.properties.comment_markdown = { type: "string" };
    delete remoteV2.components.schemas.CommentBody.properties.assignee;
    // Removed operation in v2
    delete remoteV2.paths["/v2/team/{team_id}/legacy"];
    // Added operation in v2
    remoteV2.paths["/v2/task/{task_id}/watcher"] = {
      post: {
        operationId: "AddTaskWatcher",
        summary: "Add task watcher",
        responses: { "200": { description: "OK" } },
      },
    };

    const remoteV3 = structuredClone(localV3) as any;
    // Path parameter rename in v3 (same method + operationId)
    remoteV3.paths["/api/v3/workspaces/{workspace_id}/acl/{entity_type}/{entity_id}"] = {
      patch: {
        operationId: "publicPatchAcl",
        summary: "Update ACL",
        parameters: [
          { name: "workspace_id", in: "path", required: true, schema: { type: "string" } },
          { name: "entity_type", in: "path", required: true, schema: { type: "string" } },
          { name: "entity_id", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: { "200": { description: "OK" } },
      },
    };
    delete remoteV3.paths["/api/v3/workspaces/{workspace_id}/acl/{object_type}/{object_id}"];

    // Parameter added + body property removed in v3
    remoteV3.paths["/api/v3/workspaces/{workspace_id}/auditlogs"].post.parameters.push(
      { name: "cursor", in: "query", required: false, schema: { type: "string" } },
      { name: "limit", in: "query", required: true, schema: { type: "integer" } },
    );
    delete remoteV3.paths["/api/v3/workspaces/{workspace_id}/auditlogs"].post.requestBody.content[
      "application/json"
    ].schema.properties.pagination;

    // Added operation in v3
    remoteV3.paths["/api/v3/workspaces/{workspace_id}/skills"] = {
      get: {
        operationId: "listAiSkills",
        summary: "List AI skills",
        responses: { "200": { description: "OK" } },
      },
    };

    const report = compareOpenApiSpecs(
      { v2: localV2, v3: localV3 },
      { v2: remoteV2, v3: remoteV3 },
      { generatedAt: "2026-12-21T09:00:00.000Z" },
    );

    expect(report.hasDrift).toBe(true);
    expect(report.summary).toEqual({
      added: 2,
      removed: 1,
      renamed: 1,
      changed: 2,
      descriptionOnly: 1,
    });

    // v2 assertions
    expect(report.versions.v2.added).toEqual([
      {
        method: "POST",
        path: "/v2/task/{task_id}/watcher",
        operationId: "AddTaskWatcher",
        summary: "Add task watcher",
      },
    ]);
    expect(report.versions.v2.removed).toEqual([
      {
        method: "DELETE",
        path: "/v2/team/{team_id}/legacy",
        operationId: "DeleteLegacy",
      },
    ]);
    const v2CommentChange = report.versions.v2.changed.find((c) => c.operationId === "CreateTaskComment");
    expect(v2CommentChange?.descriptionOnly).toBe(false);
    expect(v2CommentChange?.bodyPropertiesAdded).toEqual(["comment_markdown"]);
    expect(v2CommentChange?.bodyPropertiesRemoved).toEqual(["assignee"]);

    const v2GetTaskChange = report.versions.v2.changed.find((c) => c.operationId === "GetTask");
    expect(v2GetTaskChange?.descriptionOnly).toBe(true);

    // v3 assertions
    expect(report.versions.v3.renamed).toEqual([
      {
        method: "PATCH",
        fromPath: "/api/v3/workspaces/{workspace_id}/acl/{object_type}/{object_id}",
        toPath: "/api/v3/workspaces/{workspace_id}/acl/{entity_type}/{entity_id}",
        operationId: "publicPatchAcl",
        summary: "Update ACL",
      },
    ]);
    expect(report.versions.v3.removed).toEqual([]);
    expect(report.versions.v3.added).toEqual([
      {
        method: "GET",
        path: "/api/v3/workspaces/{workspace_id}/skills",
        operationId: "listAiSkills",
        summary: "List AI skills",
      },
    ]);
    const v3AuditChange = report.versions.v3.changed.find((c) => c.operationId === "queryAuditLog");
    expect(v3AuditChange?.descriptionOnly).toBe(false);
    expect(v3AuditChange?.parametersAdded).toEqual([
      { name: "cursor", in: "query", required: false },
      { name: "limit", in: "query", required: true },
    ]);
    expect(v3AuditChange?.bodyPropertiesRemoved).toEqual(["pagination"]);

    // Markdown output
    const markdown = renderDriftMarkdown(report);
    expect(markdown).toContain("# ClickUp API drift report");
    expect(markdown).toContain("Drift detected");
    expect(markdown).toContain("### Added (1)");
    expect(markdown).toContain("### Removed (1)");
    expect(markdown).toContain("### Renamed paths (1)");
    expect(markdown).toContain("`PATCH /api/v3/workspaces/{workspace_id}/acl/{object_type}/{object_id}` -> `/api/v3/workspaces/{workspace_id}/acl/{entity_type}/{entity_id}`");
    expect(markdown).toContain("body added: `comment_markdown`");
    expect(markdown).toContain("body removed: `assignee`");
    expect(markdown).toContain("params added: `cursor` (query), `limit` (query, required)");
    expect(markdown).toContain("### Description only (1)");
  });

  test("ignores description-only changes by default and counts them with strict", () => {
    const localV2 = makeBaseV2();
    const localV3 = makeBaseV3();
    const remoteV2 = structuredClone(localV2) as any;
    remoteV2.paths["/v2/task/{task_id}"].get.description = "Slightly reworded text.";
    remoteV2.paths["/v2/task/{task_id}"].get.responses["200"].example = { id: "123" };

    const relaxed = compareOpenApiSpecs({ v2: localV2, v3: localV3 }, { v2: remoteV2, v3: structuredClone(localV3) });
    expect(relaxed.hasDrift).toBe(false);
    expect(relaxed.strict).toBe(false);
    expect(relaxed.summary.descriptionOnly).toBe(1);
    expect(relaxed.summary.changed).toBe(0);

    const strict = compareOpenApiSpecs(
      { v2: localV2, v3: localV3 },
      { v2: remoteV2, v3: structuredClone(localV3) },
      { strict: true },
    );
    expect(strict.hasDrift).toBe(true);
    expect(strict.strict).toBe(true);
    expect(strict.summary.descriptionOnly).toBe(1);
    expect(renderDriftMarkdown(strict)).toContain("(strict mode)");
  });

  test("handles circular local $ref pointers without throwing", () => {
    const spec: OpenApiSpec = {
      openapi: "3.0.0",
      components: {
        schemas: {
          Node: {
            type: "object",
            properties: {
              name: { type: "string" },
              child: { $ref: "#/components/schemas/Node" },
            },
          },
        },
      },
      paths: {
        "/v2/tree": {
          post: {
            operationId: "CreateTree",
            requestBody: {
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Node" },
                },
              },
            },
          },
        },
      },
    };

    const report = compareOpenApiSpecs(
      { v2: spec, v3: { paths: {} } },
      { v2: structuredClone(spec), v3: { paths: {} } },
    );
    expect(report.hasDrift).toBe(false);
  });

  test("parses CLI options and exits with code 2 on invalid arguments", () => {
    expect(parseDriftArgs([])).toEqual({ json: false, strict: false });
    expect(parseDriftArgs(["--json", "--strict", "--output", "out.json"])).toEqual({
      json: true,
      strict: true,
      output: "out.json",
    });
    expect(parseDriftArgs(["--output=report.md"])).toEqual({
      json: false,
      strict: false,
      output: "report.md",
    });
    expect(() => parseDriftArgs(["--output"])).toThrow("Option --output requires a file path.");
    expect(() => parseDriftArgs(["--unknown"])).toThrow("Unknown option: --unknown");

    const proc = Bun.spawnSync(["bun", "run", "scripts/check-api-drift.ts", "--unknown"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(proc.exitCode).toBe(2);
    expect(proc.stderr.toString()).toContain("Unknown option: --unknown");
  });
});
