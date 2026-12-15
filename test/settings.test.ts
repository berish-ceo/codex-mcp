import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { findSession, pruneSessions, recordSession, type SessionRecord } from "../src/sessions.js";

describe("loadConfig", () => {
  it("uses the documented defaults", () => {
    expect(loadConfig({})).toMatchObject({
      codexPath: "codex",
      defaultModel: "gpt-6.2-sol",
      defaultEffort: "medium",
      allowedModels: null,
      disabledMcpServers: [],
      disabledPlugins: [],
      hardLimitSeconds: 900,
      maxConcurrent: 4,
      sessionRetentionDays: 7,
      progress: false,
    });
  });

  it("reads the settings and rejects invalid values", () => {
    const config = loadConfig({
      CODEX_MCP_ALLOWED_MODELS: "gpt-6-luna, gpt-6.2-sol",
      CODEX_MCP_DISABLED_MCP_SERVERS: "node_repl, computer-use",
      CODEX_MCP_DISABLED_PLUGINS: "browser@openai-bundled",
      CODEX_MCP_HARD_LIMIT_SECONDS: "600",
      CODEX_MCP_PROGRESS: "1",
    });
    expect(config).toMatchObject({
      allowedModels: ["gpt-6-luna", "gpt-6.2-sol"],
      disabledMcpServers: ["node_repl", "computer-use"],
      disabledPlugins: ["browser@openai-bundled"],
      hardLimitSeconds: 600,
      progress: true,
    });
    expect(() => loadConfig({ CODEX_MCP_MAX_CONCURRENT: "zero" })).toThrow(/CODEX_MCP_MAX_CONCURRENT/);
  });
});

describe("sessions", () => {
  it("finds fresh sessions and prunes expired ones", async () => {
    const stateDir = await mkdtemp(join(tmpdir(), "codex-mcp-sessions-"));
    const now = new Date("2026-11-26T00:00:00Z");
    const record = (session_id: string, created_at: string): SessionRecord => ({
      session_id,
      capability: "codex_agent",
      workdir: null,
      model: "gpt-6.2-sol",
      effort: "medium",
      created_at,
    });
    await recordSession(stateDir, record("old", "2026-11-17T00:00:00Z"));
    await recordSession(stateDir, record("fresh", "2026-11-25T00:00:00Z"));
    await writeFile(join(stateDir, "ignored.txt"), "");

    expect(await findSession(stateDir, "old", 7, now)).toBeNull();
    expect(await findSession(stateDir, "fresh", 7, now)).toMatchObject({ session_id: "fresh" });
    await pruneSessions(stateDir, 7, now);
    expect(await findSession(stateDir, "old", 30, now)).toBeNull();
    expect(await findSession(stateDir, "fresh", 7, now)).toMatchObject({ session_id: "fresh" });
  });
});
