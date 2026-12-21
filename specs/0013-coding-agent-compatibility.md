# 0013 Coding agent compatibility

Status: done

## Goal

Support Claude Code, Codex and Antigravity CLI (agy) through skills and MCP without changing credentials or existing integrations.

## Behavior

`mcp setup --clients antigravity` (alias `agy`) writes a named stdio entry to `~/.gemini/config/mcp_config.json`, under `mcpServers`. This is global across sessions even with `--project`. The default remains the four project clients (claude-code, codex, gemini, opencode); Antigravity requires explicit selection. Entries contain command, args and disabled=false, never API keys. Existing names require --force. Malformed configuration fails before any writes.

`agent skill install` targets codex, claude-code and antigravity-cli through the official manager, including --global. The embedded list includes supported agent identifiers. Installation verifies registrations for all three. `agent install` retains its two project MCP files; Antigravity MCP setup is a separate explicit command to avoid replacing a global server shared by other projects.

`doctor` reports binaries, skill files in project/global locations, and MCP configuration for all three, without network calls or writes. Missing optional clients/configurations warn. Existing malformed MCP files fail. Global Antigravity skill registration in skills.json remains user-managed; filesystem presence alone does not establish that a session loaded the skill.

## Design

- Extend src/mcp/setup.ts with an injectable home and global target, preserving atomic writes and existing formats.
- Extend src/agent/skills.ts and CLI help/list metadata with the manager identifiers.
- Extend doctor local checks, with injectable home for isolated tests.
- Keep .codex/skills canonical; relative symlinks in .agents/skills and .claude/skills expose the same content. Validate links and identical instruction files below 24000 bytes in scripts/check-skills.ts.
- No new dependency, credential or ClickUp configuration key. Existing exit codes apply.

## Surface

| Command | Change | Options | data | Exit codes | Credentials |
| --- | --- | --- | --- | --- | --- |
| mcp setup | Explicit global Antigravity target, agy alias | --clients, --project unchanged | existing result with global path in files[] | 2,3,4,5,6,7,130 | existing profile vault only |
| agent skill list | Supported agents per skill | none | skills[].agents added | 0 | none |
| agent skill install | Three manager targets | existing --global, --force | existing skills[] | 1,6 | none |
| doctor | Agent binary, MCP and skill checks | existing --online | existing checks[] | 3 | existing vault only |

## Tasks

- [x] Implement mcp setup target and help. #termfy-mcp-client
- [x] Install/list skills and expose repository links. #termfy-cli
- [x] Extend doctor diagnostics. #termfy-cli
- [x] Update user docs, setup skill and CLISPEC. #termfy-docs

## Tests

- [x] Antigravity writes only injected home; preserve entries, force conflict, invalid JSON, alias and duplicate selection.
- [x] Existing four clients and agent install retain their scope.
- [x] Skill install verifies all agents; list metadata includes supported agents.
- [x] Doctor reports missing/present/malformed Antigravity configuration without exposing secrets.
- [x] Skills and docs checks, typecheck and Bun tests pass; build validated without touching dist.

## Notes

- 2026-12-05: User brief supplies scope and authorizes conservative choices without an interview. Installed agy help and embedded documentation expose global/plugin MCP scopes, not project MCP files. Installed skills manager calls this agent antigravity-cli. The 24000-byte limit is treated as a requested compatibility constraint; runtime truncation has not been exercised.

- 2026-12-05: implementation validated with isolated filesystem fixtures and MCP SDK tests; build output redirected temporarily inside the repository to honor the dist prohibition. Interactive client sessions and runtime rule truncation were not exercised.
