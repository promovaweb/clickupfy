/** Verifies opt-in global Antigravity MCP setup and read-only diagnostics. */
import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeClientEntries, runMcpSetup } from "../src/mcp/setup.ts";
import { collectDoctorChecks } from "../src/cli/commands/doctor.ts";
import { SKILL_NAMES } from "../src/agent/skills.ts";
import { fakeClickUp, testEnv } from "./helpers/clickup.ts";

const directories: string[] = [];
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "clickupfy-agy-"));
  directories.push(root);
  const home = join(root, "home");
  const project = join(root, "project");
  const path = join(home, ".gemini/config/mcp_config.json");
  mkdirSync(join(home, ".gemini/config"), { recursive: true });
  mkdirSync(project);
  return { home, project, path };
}
afterEach(() => { for (const p of directories.splice(0)) rmSync(p, { recursive: true, force: true }); });

test("global entry preserves settings and requires force for an existing name", () => {
  const f = fixture();
  const original = { preference: true, mcpServers: { other: { command: "other", env: { SYNTHETIC: "untouched" } } } };
  writeFileSync(f.path, JSON.stringify(original));
  const options = { ...f, name: "project-one", clients: ["antigravity"] as const, args: ["mcp", "serve", "--account", "work", "--list", "L1"], force: false };
  expect(writeClientEntries(options)).toEqual([f.path]);
  const content = readFileSync(f.path, "utf8");
  expect(JSON.parse(content)).toEqual({ ...original, mcpServers: { ...original.mcpServers, "project-one": { command: "clickupfy", args: options.args, disabled: false } } });
  expect(existsSync(join(f.project, ".gemini"))).toBe(false);
  expect(() => writeClientEntries(options)).toThrow("--force");
  expect(readFileSync(f.path, "utf8")).toBe(content);
  writeClientEntries({ ...options, force: true, args: ["mcp", "serve", "--list", "L2"] });
  expect(JSON.parse(readFileSync(f.path, "utf8")).mcpServers.other).toEqual(original.mcpServers.other);
});

test("invalid global JSON or server map prevents every client write", () => {
  const f = fixture();
  for (const invalid of ["invalid", "null", '{"mcpServers":[]}']) {
    writeFileSync(f.path, invalid);
    expect(() => writeClientEntries({ ...f, name: "test", clients: ["claude-code", "antigravity"], args: ["mcp"], force: false })).toThrow();
    expect(existsSync(join(f.project, ".mcp.json"))).toBe(false);
    expect(readFileSync(f.path, "utf8")).toBe(invalid);
  }
});

test("agy alias and duplicate names select one global file through setup", async () => {
  const f = fixture();
  const api = fakeClickUp({
    "GET /team/111/space": () => Response.json({ spaces: [{ id: "S1", name: "Space" }] }),
    "GET /space/S1/list": () => Response.json({ lists: [{ id: "L1", name: "List" }] }),
    "GET /space/S1/folder": () => Response.json({ folders: [] }),
  });
  const env = await testEnv(api);
  const saved = { ...process.env };
  try {
    Object.assign(process.env, env.env);
    const result = await runMcpSetup({ ...f, name: "project-one", clients: "agy,antigravity", account: "work", space: "S1", list: "L1", interactive: false });
    expect(result.files).toEqual([f.path]);
    const globalContent = readFileSync(f.path, "utf8");
    const defaults = await runMcpSetup({ ...f, name: "local-only", account: "work", space: "S1", list: "L1", interactive: false });
    expect(defaults.files).toHaveLength(4);
    expect(defaults.files.every(path => path.startsWith(f.project))).toBe(true);
    expect(readFileSync(f.path, "utf8")).toBe(globalContent);
    expect(readFileSync(f.path, "utf8")).not.toContain("pk_test");
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
    await env.close();
    api.stop();
  }
});

test("doctor reports global missing, valid and malformed config without leaking content", () => {
  const f = fixture();
  const check = () => collectDoctorChecks(undefined, { cwd: f.project, home: f.home }).checks;
  expect(check().find(c => c.name === "antigravity-config")?.status).toBe("warn");
  expect(check().find(c => c.name === "skills-antigravity-project")?.status).toBe("warn");
  expect(check().find(c => c.name === "skills-antigravity-global")?.status).toBe("warn");
  writeFileSync(f.path, JSON.stringify({ mcpServers: { test: { command: "clickupfy", args: ["mcp", "serve", "--list", "L1"], env: { SECRET: "synthetic-secret" } } } }));
  expect(check().find(c => c.name === "antigravity-config")?.status).toBe("ok");
  expect(JSON.stringify(check())).not.toContain("synthetic-secret");
  for (const agent of ["claude-code", "codex", "antigravity"]) expect(check().some(c => c.name === `agent-${agent}`)).toBe(true);
  for (const name of SKILL_NAMES) {
    const dir = join(f.home, ".gemini/antigravity-cli/skills", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "# skill\n");
  }
  const globalSkills = check().find(c => c.name === "skills-antigravity-global");
  expect(globalSkills?.status).toBe("ok");
  expect(globalSkills?.detail).toContain("session loading not checked");
  for (const invalid of ["invalid", "null", "[]", '{"mcpServers":[]}']) {
    writeFileSync(f.path, invalid);
    expect(check().find(c => c.name === "antigravity-config")?.status).toBe("fail");
    expect(readFileSync(f.path, "utf8")).toBe(invalid);
  }
});
