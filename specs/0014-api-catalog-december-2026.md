# 0014 API catalog refresh (December 2026)

Status: done

## Goal

Bring the generic API catalog in line with the official ClickUp OpenAPI
specifications published on 2026-12-21, so every public v2 and v3 operation
is reachable from the CLI and the MCP server.

## Behavior

- `api/v2.json` and `api/v3.json` are replaced by the published files
  (`scripts/generate-api.ts --fetch`). The v3 file stays stored as JSON.
- The catalog grows from 173 to 211 operations: 138 in v2 (unchanged count)
  and 73 in v3 (35 before). New v3 groups: scheduled chat messages and
  channel follow/unfollow, a single chat message, AI Skills, AI credit usage,
  ACL read operations, Personal Priorities, people fields, task group
  watchers, lists, point estimates, tags and time estimates by user, page and
  attachment deletion, and OpenID Connect `userinfo` and `jwks`.
- Existing CLI names and MCP tool names stay stable. The generator must not
  rename any existing operation. The v3 `publicPatchAcl` path changed its
  parameters from `{object_type}/{object_id}` to `{entity_type}/{entity_id}`;
  its CLI and tool names stay the same.
- `v2-create-task-comment` and `v2-create-threaded-comment` accept
  `comment_markdown` in the body.
- `v3-query-audit-log` moves pagination from the body (`pagination`) to the
  query (`cursor`, `limit`). This follows the upstream contract; the changelog
  records it.
- New operations follow the existing rules: `DELETE` asks for confirmation or
  `--yes`, `--read-only` MCP mode registers only read operations, pinned ids
  fill declared parameters.
- `api/mapa-2026-12-21.csv` replaces `api/mapa-2026-11-29.csv` with one row
  per operation (211 rows) in the same columns.

## Design

- No change to the generator logic unless a new operation breaks it (name
  collision, unsupported content type, unresolved `$ref`). Any fix goes to
  `scripts/generate-api.ts` or `api/overrides.json`, with a test.
- POST `userinfo` and GET `userinfo` must produce distinct stable names.
- No new dependency, credential or configuration key. Existing exit codes
  apply.
- High level tools for Personal Priorities and scheduled messages are out of
  scope; the catalog tools cover them.

## Surface

| Command | Change | Options | data | Exit codes | Credentials |
| --- | --- | --- | --- | --- | --- |
| api list | 211 operations | unchanged | unchanged | 0 | none |
| api describe / call | new operations accepted | unchanged | unchanged | existing | existing vault |
| MCP | 38 new `clickupfy_api_v3_*` tools | unchanged | unchanged | existing | existing vault |

## Tasks

- [x] Fetch the specifications and regenerate `src/api/catalog.json`. #termfy-api
- [x] Generate `api/mapa-2026-12-21.csv` and remove the November file. #termfy-api
- [x] Update counts and examples in `docs/`, `docs/user/`, README, `npm/README.md`, `CLISPEC.md` and spec 0009. #termfy-docs
- [x] Regenerate `docs/opencli.json` when the registry output changes. #termfy-cli

## Tests

- [x] Catalog tests cover the new count, stable names for every pre-existing operation, and distinct names for the new ones.
- [x] `api call --dry-run` validates one new read operation, one new `DELETE` and the audit log query pagination.
- [x] MCP read-only mode excludes the new write operations.
- [x] `bun run validate` passes; `generate-api.ts --check` passes.

## Notes

- 2026-12-21: comparison of the stored files (commit `e09220c`, 2026-10-26) with the published ones: v2 138 to 138 with `comment_markdown` added in two comment endpoints; v3 35 to 73, one path renamed (ACL patch), 31 operations with changed descriptions, parameters or bodies.
