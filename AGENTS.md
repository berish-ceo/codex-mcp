# Repository Instructions

## Purpose and Scope

- codex-mcp is an MCP server that gives MCP clients the local Codex as a read-only research agent, plus
  capabilities: ready research scenarios, each published as its own MCP tool. Accepted design lives in
  [docs/architecture.md](docs/architecture.md); decisions come from the sessions in [docs/sessions/qa/](docs/sessions/qa/).
- The inner agent never writes files. Do not add write modes, write-capable tools or sandbox modes other than
  `read-only`; writing work belongs to native Codex subagents.
- Do not change `~/.codex/tools/antigravity-mcp` or other repositories from this project.

## Stack and Commands

- TypeScript on Node.js 24, ESM, strict `tsc` build into `dist/`. The MCP layer uses the official MCP TypeScript SDK;
  v2 (`@modelcontextprotocol/server`); input schemas use `zod` 4.
- Package manager: `pnpm`. Formatting and linting: biome. Tests: `vitest`.
- Commands: `pnpm install`, `pnpm build`, `pnpm test`, `pnpm lint` (biome check), and a direct capability run
  without an MCP client, `pnpm capability <name> --input '<json>'` (needs a build and a Codex CLI that knows the model;
  set `CODEX_MCP_CODEX_PATH` when the `codex` on `PATH` is too old).
- Biome skips Markdown: documents keep their own formatting.
- Installation from GitHub runs through `npx github:berish-ceo/codex-mcp`, so the `prepare` script must build the
  package.

## Layout

- `src/capabilities/` holds one capability per file. The server loads them from `dist/capabilities/` at startup;
  never register a capability by hand in server code. Every file there must default-export a capability, so helpers
  live elsewhere in `src/`.
- All Codex process handling (`codex exec`, `resume`, flags, event parsing) stays in `src/codex.ts` so the engine can
  be replaced in one place. `src/run.ts` owns one tool call: checks, queue, sessions and the common response.
- Tests run `test/fake-codex.mjs` instead of Codex through `ServerConfig.codexPath`.
- Runtime state lives in `~/.cache/codex-mcp/`: queue slots and `sessions.jsonl`.

## Behavior Invariants

- Every inner run is read-only and uses `-c notify=[]`, the environment marker `CODEX_MCP_INNER=1` and a
  `codex-mcp-run-*` directory as `TMPDIR`. Codex passes MCP servers only a fixed set of variables that includes
  `TMPDIR`, so a nested server detects an inner run by either marker and publishes no tools.
- `codex exec resume` does not restore the working directory and has no `-s` or `-C`: continuation runs in the
  original `workdir` as the process directory and passes `-c sandbox_mode="read-only"`, the model and the effort.
- Responses keep the common schema and the text markers `PARTIAL (<reason>):` and `FALLBACK_REQUIRED:`; callers'
  research rules depend on them.
- Queue waiting counts toward the hard limit, and the hard limit must stay below the client `tool_timeout_sec`.

## Documents

| Document | Update when |
| --- | --- |
| `README.md` | Tools, settings, installation or accepted risks change |
| `docs/architecture.md` | Design, behavior, settings or deferred items change |
| `docs/capabilities.md` | The capability interface changes, in the same change |
| `CHANGELOG.md` | Any user-visible change |
| `docs/runbooks/interactive-question-answer-session.md` | Only by recopying from eventa-lab with a new source note |
| `docs/sessions/qa/` | A Q&A session runs; never rewrite closed sessions |

- Design questions go through a Q&A session by the copied runbook. Contracts live in
  `docs/sessions/qa/YYYY-MM-DD-<topic>.md`; this repository has no task tracker.
- README and docs are written in Russian; this file stays in English.
