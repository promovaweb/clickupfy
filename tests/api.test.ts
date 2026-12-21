/**
 * Spec 0009: API catalog commands (`api list|describe|call`, plus the hidden
 * 0.9.0 form `api v2-<slug>`) and the generated `clickupfy_api_*` tools,
 * against a fake ClickUp API.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakeClickUp, testEnv, toolJson, type FakeApi, type TestEnv } from "./helpers/clickup.ts";
import { apiOperations, findApiOperation } from "../src/api/catalog.ts";
import { buildApiMapCsv, MAP_HEADERS } from "../scripts/generate-api-map.ts";

/** Every CLI name present before the December 2026 refresh (spec 0014). */
const PRE_EXISTING_CLI_NAMES = [
  "v2-create-task-attachment", "v2-get-access-token", "v2-get-authorized-user", "v2-get-authorized-teams",
  "v2-create-checklist", "v2-edit-checklist", "v2-delete-checklist", "v2-create-checklist-item",
  "v2-edit-checklist-item", "v2-delete-checklist-item", "v2-get-task-comments", "v2-create-task-comment",
  "v2-get-chat-view-comments", "v2-create-chat-view-comment", "v2-get-list-comments", "v2-create-list-comment",
  "v2-update-comment", "v2-delete-comment", "v2-get-threaded-comments", "v2-create-threaded-comment",
  "v2-get-accessible-custom-fields", "v2-get-folder-available-fields", "v2-get-space-available-fields",
  "v2-get-team-available-fields", "v2-set-custom-field-value", "v2-remove-custom-field-value", "v2-add-dependency",
  "v2-delete-dependency", "v2-add-task-link", "v2-delete-task-link", "v2-get-folders", "v2-create-folder",
  "v2-get-folder", "v2-update-folder", "v2-delete-folder", "v2-move-folder", "v2-get-goals", "v2-create-goal",
  "v2-get-goal", "v2-update-goal", "v2-delete-goal", "v2-create-key-result", "v2-edit-key-result",
  "v2-delete-key-result", "v2-invite-guest-to-workspace", "v2-get-guest", "v2-edit-guest-on-workspace",
  "v2-remove-guest-from-workspace", "v2-add-guest-to-task", "v2-remove-guest-from-task", "v2-add-guest-to-list",
  "v2-remove-guest-from-list", "v2-add-guest-to-folder", "v2-remove-guest-from-folder", "v2-get-lists",
  "v2-create-list", "v2-create-folder-from-template", "v2-get-folderless-lists", "v2-create-folderless-list",
  "v2-get-list", "v2-update-list", "v2-delete-list", "v2-add-task-to-list", "v2-remove-task-from-list",
  "v2-get-task-members", "v2-get-list-members", "v2-get-custom-roles", "v2-shared-hierarchy", "v2-get-spaces",
  "v2-create-space", "v2-get-space", "v2-update-space", "v2-delete-space", "v2-get-space-tags",
  "v2-create-space-tag", "v2-edit-space-tag", "v2-delete-space-tag", "v2-add-tag-to-task",
  "v2-remove-tag-from-task", "v2-get-tasks", "v2-create-task", "v2-get-task", "v2-update-task", "v2-delete-task",
  "v2-get-filtered-team-tasks", "v2-merge-tasks", "v2-get-task-s-timein-status",
  "v2-get-bulk-tasks-timein-status", "v2-get-task-templates", "v2-get-list-templates", "v2-get-folder-templates",
  "v2-create-task-from-template", "v2-create-folder-list-from-template", "v2-create-space-list-from-template",
  "v2-get-workspaceseats", "v2-get-workspaceplan", "v2-create-user-group", "v2-get-custom-items",
  "v2-update-team", "v2-delete-team", "v2-get-teams1", "v2-gettrackedtime", "v2-tracktime", "v2-edittimetracked",
  "v2-deletetimetracked", "v2-gettimeentrieswithinadaterange", "v2-createatimeentry", "v2-getsingulartimeentry",
  "v2-updateatime-entry", "v2-deleteatime-entry", "v2-gettimeentryhistory", "v2-getrunningtimeentry",
  "v2-getalltagsfromtimeentries", "v2-addtagsfromtimeentries", "v2-changetagnamesfromtimeentries",
  "v2-removetagsfromtimeentries", "v2-startatime-entry", "v2-stopatime-entry", "v2-invite-user-to-workspace",
  "v2-get-user", "v2-edit-user-on-workspace", "v2-remove-user-from-workspace", "v2-get-team-views",
  "v2-create-team-view", "v2-get-space-views", "v2-create-space-view", "v2-get-folder-views",
  "v2-create-folder-view", "v2-get-list-views", "v2-create-list-view", "v2-get-view", "v2-update-view",
  "v2-delete-view", "v2-get-view-tasks", "v2-get-webhooks", "v2-create-webhook", "v2-update-webhook",
  "v2-delete-webhook", "v3-get-chat-channels", "v3-create-chat-channel", "v3-create-location-chat-channel",
  "v3-create-direct-message-chat-channel", "v3-get-chat-channel", "v3-update-chat-channel",
  "v3-delete-chat-channel", "v3-get-chat-channel-followers", "v3-get-chat-channel-members",
  "v3-get-chat-messages", "v3-create-chat-message", "v3-patch-chat-message", "v3-delete-chat-message",
  "v3-get-chat-message-reactions", "v3-create-chat-reaction", "v3-delete-chat-reaction",
  "v3-get-chat-message-replies", "v3-create-reply-message", "v3-get-chat-message-tagged-users",
  "v3-get-parent-entity-attachments", "v3-post-entity-attachment", "v3-public-patch-acl", "v3-query-audit-log",
  "v3-get-subtypes", "v3-search-docs-public", "v3-create-doc-public", "v3-get-doc-public",
  "v3-get-doc-page-listing-public", "v3-get-doc-pages-public", "v3-create-page-public", "v3-get-page-public",
  "v3-edit-page-public", "v3-move-task", "v3-replace-time-estimates-by-user", "v3-update-time-estimates-by-user",
] as const;

let api: FakeApi;
let env: TestEnv;

beforeAll(async () => {
  api = fakeClickUp({
    "GET /task/abc": () => Response.json({ id: "abc", name: "Fix login" }),
    "DELETE /task/abc": () => Response.json({}),
    "GET /list/901/task": () => Response.json({ tasks: [{ id: "t1" }] }),
    "GET /team/111/space": () => Response.json({ spaces: [{ id: "S1" }] }),
    "POST /task/abc/attachment": () => Response.json({ id: "att1" }),
    "v3 GET /workspaces/111/chat/channels": () => Response.json({ data: [] }),
  });
  env = await testEnv(api);
});

afterAll(async () => {
  await env.close();
  api.stop();
});

function last() {
  return api.requests[api.requests.length - 1]!;
}

describe("catalog", () => {
  test("has 211 operations with stable pre-existing names and distinct new ones", () => {
    expect(apiOperations.length).toBe(211);
    expect(apiOperations.filter((o) => o.version === "v2").length).toBe(138);
    expect(apiOperations.filter((o) => o.version === "v3").length).toBe(73);
    expect(new Set(apiOperations.map((o) => o.cli)).size).toBe(211);
    expect(new Set(apiOperations.map((o) => o.tool)).size).toBe(211);

    const byCli = new Map(apiOperations.map((o) => [o.cli, o]));
    for (const cli of PRE_EXISTING_CLI_NAMES) {
      const entry = byCli.get(cli);
      expect(entry).toBeDefined();
      expect(entry!.tool).toBe(`clickupfy_api_${cli.replaceAll("-", "_")}`);
    }

    const op = findApiOperation("v2-get-task");
    expect(op.id).toBe("GetTask");
    expect(op.tool).toBe("clickupfy_api_v2_get_task");
    expect(findApiOperation("clickupfy_api_v2_get_task")).toBe(op);

    // Distinct names for GET and POST OpenID Connect userinfo.
    const getUserinfo = findApiOperation("v3-get-oidc-userinfo");
    const postUserinfo = findApiOperation("v3-post-oidc-userinfo");
    expect(getUserinfo.method).toBe("GET");
    expect(postUserinfo.method).toBe("POST");
    expect(getUserinfo.tool).not.toBe(postUserinfo.tool);

    // ACL patch keeps its stable name after switching path params to entity_type/entity_id.
    const patchAcl = findApiOperation("v3-public-patch-acl");
    expect(patchAcl.path).toBe("/workspaces/{workspace_id}/{entity_type}/{entity_id}/acls");
    expect(patchAcl.tool).toBe("clickupfy_api_v3_public_patch_acl");
  });

  test("the generator check finds the committed catalog current", () => {
    const r = Bun.spawnSync(["bun", "run", "scripts/generate-api.ts", "--check"], { cwd: join(import.meta.dir, "..") });
    expect(r.exitCode).toBe(0);
  });

  test("the map generator matches the committed CSV with 211 rows", () => {
    const csv = buildApiMapCsv(apiOperations);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe(MAP_HEADERS.join(","));
    expect(lines.length).toBe(212);
    expect(csv).toContain("\nv3,Personal Priorities,GET,");
    expect(csv).toContain("clickupfy_api_v3_list_skills,,sim,não,AI Skills,");
    const r = Bun.spawnSync(["bun", "run", "scripts/generate-api-map.ts", "--check"], { cwd: join(import.meta.dir, "..") });
    expect(r.exitCode).toBe(0);
  });
});

describe("api commands", () => {
  test("api list --json filters by group and effect", async () => {
    const all = await env.cli(["api", "list", "--json"]);
    expect(all.code).toBe(0);
    expect(all.json.data.total).toBe(211);
    expect(all.json.data.sources).toHaveLength(2);
    const reads = await env.cli(["api", "list", "--read-only", "--group", "tasks", "--json"]);
    const ops = reads.json.data.operations as Array<{ group: string; readOnly: boolean; id: string }>;
    expect(ops.length).toBeGreaterThan(0);
    expect(ops.every((o) => o.group === "Tasks" && o.readOnly)).toBe(true);
    expect(ops.some((o) => o.id === "GetTask")).toBe(true);
  });

  test("api describe of a known operation returns the input schema", async () => {
    const r = await env.cli(["api", "describe", "GetTask", "--json"]);
    expect(r.code).toBe(0);
    expect(r.json.data).toMatchObject({ id: "GetTask", method: "GET", path: "/task/{task_id}", cli: "v2-get-task" });
    expect(r.json.data.inputSchema.properties.path.required).toEqual(["task_id"]);
    const del = await env.cli(["api", "describe", "v2-delete-task", "--json"]);
    expect(del.json.data.inputSchema.properties.confirm).toBeDefined();
    const text = await env.cli(["api", "describe", "clickupfy_api_v2_get_task"]);
    expect(text.stdout).toContain("GET /task/{task_id}");
    expect((await env.cli(["api", "describe", "NoSuchOperation", "--json"])).code).toBe(6);
  });

  test("api call sends the request to the documented path", async () => {
    const r = await env.cli(["api", "call", "v2-get-task", "--path", '{"task_id":"abc"}', "--json"]);
    expect(r.code).toBe(0);
    expect(r.json.data).toEqual({ id: "abc", name: "Fix login" });
    expect(last()).toMatchObject({ method: "GET", path: "/task/abc", version: "v2" });
  });

  test("the 0.9.0 form api v2-<slug> still works", async () => {
    const r = await env.cli(["api", "v2-get-task", "--path", '{"task_id":"abc"}', "--json"]);
    expect(r.code).toBe(0);
    expect(r.json.data.id).toBe("abc");
  });

  test("query arrays follow the v2 convention and v3 goes to /api/v3", async () => {
    const r = await env.cli(["api", "call", "GetTasks", "--path", '{"list_id":"901"}', "--query", '{"statuses":["to do","done"]}', "--json"]);
    expect(r.code).toBe(0);
    expect(last().query.getAll("statuses[]")).toEqual(["to do", "done"]);
    const v3 = await env.cli(["api", "call", "v3-get-chat-channels", "--path", '{"workspace_id":"111"}', "--json"]);
    expect(v3.code).toBe(0);
    expect(last()).toMatchObject({ version: "v3", path: "/workspaces/111/chat/channels" });
  });

  test("--input - reads the envelope from stdin", async () => {
    const r = await env.cli(["api", "call", "v2-get-task", "--input", "-", "--json"], JSON.stringify({ path: { task_id: "abc" } }));
    expect(r.code).toBe(0);
    expect(r.json.data.id).toBe("abc");
  });

  test("repeated --file sends a multipart body", async () => {
    const a = join(env.home, "a.txt");
    const b = join(env.home, "b.txt");
    writeFileSync(a, "first file");
    writeFileSync(b, "second file");
    const r = await env.cli([
      "api", "call", "v2-create-task-attachment", "--path", '{"task_id":"abc"}',
      "--file", `attachment[0]=${a}`, "--file", `attachment[1]=${b}`, "--json",
    ]);
    expect(r.code).toBe(0);
    const body = String(last().body);
    expect(body).toContain('filename="a.txt"');
    expect(body).toContain('filename="b.txt"');
    expect(body).toContain("second file");
  });

  test("validation and confirmation errors exit with 2 without calling the API", async () => {
    const before = api.requests.length;
    expect((await env.cli(["api", "call", "v2-get-task", "--json"])).code).toBe(2);
    expect((await env.cli(["api", "call", "v2-get-task", "--path", "{bad", "--json"])).code).toBe(2);
    expect((await env.cli(["api", "call", "v2-get-task", "--path", '{"task_id":"abc","extra":1}', "--json"])).code).toBe(2);
    expect((await env.cli(["api", "call", "v2-delete-task", "--path", '{"task_id":"abc"}', "--json"])).code).toBe(2);
    expect((await env.cli(["api", "call", "v2-get-task", "--body", "{}", "--body-file", "x.json"])).code).toBe(2);
    expect((await env.cli(["api", "call", "nope", "--json"])).code).toBe(6);
    expect(api.requests.length).toBe(before);
  });

  test("--dry-run validates without sending; --yes confirms a DELETE", async () => {
    const before = api.requests.length;
    const dry = await env.cli(["api", "call", "v2-delete-task", "--path", '{"task_id":"abc"}', "--yes", "--dry-run", "--json"]);
    expect(dry.json.data).toEqual({ valid: true, operation: "DeleteTask", method: "DELETE", path: "/task/{task_id}" });
    expect(api.requests.length).toBe(before);
    const del = await env.cli(["api", "call", "v2-delete-task", "--path", '{"task_id":"abc"}', "--yes", "--json"]);
    expect(del.code).toBe(0);
    expect(last()).toMatchObject({ method: "DELETE", path: "/task/abc" });
  });

  test("--dry-run validates December 2026 read, DELETE, comment markdown and audit log query pagination", async () => {
    const before = api.requests.length;
    const readOp = await env.cli([
      "api", "call", "v3-get-personal-priorities",
      "--path", '{"workspace_id":"111","user_id":"42"}',
      "--dry-run", "--json",
    ]);
    expect(readOp.code).toBe(0);
    expect(readOp.json.data).toEqual({
      valid: true,
      operation: "getPersonalPriorities",
      method: "GET",
      path: "/workspaces/{workspace_id}/users/{user_id}/personal_priorities",
    });

    const delWithoutYes = await env.cli([
      "api", "call", "v3-delete-page-public",
      "--path", '{"workspace_id":"111","doc_id":"d1","page_id":"p1"}',
      "--dry-run", "--json",
    ]);
    expect(delWithoutYes.code).toBe(2);

    const delOp = await env.cli([
      "api", "call", "v3-delete-page-public",
      "--path", '{"workspace_id":"111","doc_id":"d1","page_id":"p1"}',
      "--yes", "--dry-run", "--json",
    ]);
    expect(delOp.code).toBe(0);
    expect(delOp.json.data).toEqual({
      valid: true,
      operation: "deletePagePublic",
      method: "DELETE",
      path: "/workspaces/{workspace_id}/docs/{doc_id}/pages/{page_id}",
    });

    const auditOp = await env.cli([
      "api", "call", "v3-query-audit-log",
      "--path", '{"workspace_id":"111"}',
      "--query", '{"cursor":"next-page","limit":25}',
      "--body", '{"applicability":"auth-and-security"}',
      "--dry-run", "--json",
    ]);
    expect(auditOp.code).toBe(0);
    expect(auditOp.json.data).toEqual({
      valid: true,
      operation: "queryAuditLog",
      method: "POST",
      path: "/workspaces/{workspace_id}/auditlogs",
    });

    const commentMd = await env.cli([
      "api", "call", "v2-create-task-comment",
      "--path", '{"task_id":"abc"}',
      "--body", '{"comment_text":"Hello","comment_markdown":"**Hello**","notify_all":true}',
      "--dry-run", "--json",
    ]);
    expect(commentMd.code).toBe(0);

    expect(api.requests.length).toBe(before);
  });

  test("API errors keep the client exit codes", async () => {
    expect((await env.cli(["api", "call", "v2-get-task", "--path", '{"task_id":"missing"}', "--json"])).code).toBe(6);
  });
});

describe("catalog tools", () => {
  test("are exposed by default with the 0.9.0 input and annotations", async () => {
    const client = await env.mcp(["mcp"]);
    const tools = (await client.listTools()).tools;
    const get = tools.find((t) => t.name === "clickupfy_api_v2_get_task")!;
    expect(get).toBeDefined();
    expect(Object.keys(get.inputSchema.properties ?? {}).sort()).toEqual(["account", "path", "query"]);
    expect(get.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: true });
    const del = tools.find((t) => t.name === "clickupfy_api_v2_delete_task")!;
    expect(del.inputSchema.required).toContain("confirm");
    expect(del.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    const attach = tools.find((t) => t.name === "clickupfy_api_v2_create_task_attachment")!;
    expect(Object.keys(attach.inputSchema.properties ?? {})).toEqual(expect.arrayContaining(["body", "contentType", "files"]));

    const result = await client.callTool({ name: "clickupfy_api_v2_get_task", arguments: { path: { task_id: "abc" } } });
    expect(result.isError).toBeFalsy();
    expect(toolJson(result)).toEqual({ id: "abc", name: "Fix login" });
    const refused = await client.callTool({ name: "clickupfy_api_v2_delete_task", arguments: { path: { task_id: "abc" } } });
    expect(refused.isError).toBe(true);
  });

  test("write tools are omitted in --read-only", async () => {
    const client = await env.mcp(["mcp", "serve", "--list", "L1", "--read-only"]);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain("clickupfy_api_v2_get_task");
    expect(names).toContain("clickupfy_api_v3_list_skills");
    expect(names).toContain("clickupfy_api_v3_get_personal_priorities");
    expect(names).toContain("clickupfy_api_v3_get_oidc_userinfo");
    expect(names).not.toContain("clickupfy_api_v2_delete_task");
    expect(names).not.toContain("clickupfy_api_v2_create_task");
    expect(names).not.toContain("clickupfy_api_v3_create_skill");
    expect(names).not.toContain("clickupfy_api_v3_put_personal_priority");
    expect(names).not.toContain("clickupfy_api_v3_delete_page_public");
    expect(names).not.toContain("clickupfy_api_v3_post_oidc_userinfo");
    expect(names.filter((n) => n.startsWith("clickupfy_api_")).length).toBe(apiOperations.filter((o) => o.readOnly).length);
  });

  test("pinned ids fill the operation parameters and refuse other values", async () => {
    const client = await env.mcp(["mcp", "serve", "--account", "work", "--list", "901"]);
    const tasks = await client.callTool({ name: "clickupfy_api_v2_get_tasks", arguments: {} });
    expect(toolJson(tasks)).toEqual({ tasks: [{ id: "t1" }] });
    expect(last().path).toBe("/list/901/task");
    const other = await client.callTool({ name: "clickupfy_api_v2_get_tasks", arguments: { path: { list_id: "902" } } });
    expect(other.isError).toBe(true);
    const spaces = await client.callTool({ name: "clickupfy_api_v2_get_spaces", arguments: {} });
    expect(spaces.isError).toBeFalsy();
    expect(last().path).toBe("/team/111/space");
    const wrong = await client.callTool({ name: "clickupfy_api_v2_get_task", arguments: { account: "other", path: { task_id: "abc" } } });
    expect(wrong.isError).toBe(true);
  });
});
