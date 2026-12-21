# 0015 ClickUp API drift monitor

Status: done

## Goal

Detect, without waiting for someone to look, every change in the official
ClickUp OpenAPI specifications (v2 and v3) that the frozen copies in `api/`
and the generated catalog do not have yet: new, removed and changed
operations. The catalog must never fall behind the published API silently.

## Behavior

- `bun run api:drift` downloads the two published specifications (same URLs
  as `scripts/generate-api.ts`) into memory or a temporary directory, never
  over `api/`, and compares them with `api/v2.json` and `api/v3.json`.
- Operations are keyed by version, HTTP method and path. The report lists,
  per version:
  - added operations, with `operationId` and `summary`;
  - removed operations, with `operationId`;
  - changed operations, after resolving local `$ref` pointers, with the kind
    of change: parameters added or removed (name, `in`, required), request
    body properties added or removed, and "description only" when only
    text fields (`summary`, `description`, examples) or responses changed.
  - A path whose parameters were only renamed (same method, same
    `operationId`) is reported as a rename, not as one removal plus one
    addition.
- Output: Markdown by default (stdout), JSON with `--json`, and the report
  written to a file with `--output <file>`.
- Exit codes of the script: 0 without drift, 1 with drift, 2 when a
  specification cannot be downloaded or parsed. Description-only changes are
  listed but do not count as drift unless `--strict` is passed.
- `.github/workflows/api-drift.yml` runs every Monday at 09:00 UTC and on
  `workflow_dispatch`. With drift, it opens one issue labeled `api-drift`
  titled `ClickUp API drift`, or updates the body of the open one, with the
  Markdown report and the run link. Without drift, it comments on the open
  issue and closes it. Fetch failures fail the job without touching issues.
  It needs only `contents: read` and `issues: write`, using `GITHUB_TOKEN`
  and the preinstalled `gh` CLI.
- The fix path stays the one of spec 0014: `generate-api.ts --fetch`,
  catalog regeneration with stable names, map CSV, docs and a release.

## Design

- New `scripts/check-api-drift.ts` (Bun, no new dependency; v3 YAML parsed
  with `Bun.YAML`). The comparison lives in an exported pure function that
  takes two pairs of spec objects and returns the report, so tests run
  without network.
- Share the source URLs with `scripts/generate-api.ts` through a small
  exported constant module (for example `scripts/api-sources.ts`) instead of
  duplicating them.
- `package.json`: `api:drift` script. `bun run validate` does not call it
  (network).
- Contributor docs: `CONTRIBUTING.md` and `docs/release.md` explain the
  monitor, the issue and the fix path. User docs (`docs/`, `docs/user/`) do
  not change: the binary surface is the same.

## Surface

| Command | Change | Options | data | Exit codes | Credentials |
| --- | --- | --- | --- | --- | --- |
| `bun run api:drift` (development script, not a binary command) | new | `--json`, `--output`, `--strict` | report | 0, 1, 2 | none |
| GitHub workflow `api-drift` | new | schedule, workflow_dispatch | issue `api-drift` | job status | `GITHUB_TOKEN` |

## Tasks

- [x] Extract the specification URLs to a shared module. #termfy-api
- [x] Implement `scripts/check-api-drift.ts` and `bun run api:drift`. #termfy-api
- [x] Add `.github/workflows/api-drift.yml`. #termfy-release
- [x] Document the monitor in `CONTRIBUTING.md` and `docs/release.md`. #termfy-docs

## Tests

- [x] Fixtures cover added, removed, renamed, parameter, body and description-only changes, in v2 and v3.
- [x] Exit code 0 without drift, 1 with drift, description-only ignored without `--strict` and counted with it.
- [x] JSON output shape and Markdown rendering.
- [x] A live run against the published specifications right after spec 0014 reports no drift.
- [x] `bun run validate` passes.

## Notes

- 2026-12-21: implemented `scripts/api-sources.ts`, `scripts/check-api-drift.ts`, `tests/api-drift.test.ts` and `.github/workflows/api-drift.yml`. Live run right after spec 0014 reported 0 differences across 138 v2 and 73 v3 operations (exit 0 in normal, `--json` and `--strict` modes).
