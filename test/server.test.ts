import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";
import { EFFORTS } from "../src/capability.js";
import type { ServerConfig } from "../src/config.js";
import { loadCapabilities } from "../src/loader.js";
import { createServer } from "../src/server.js";
import { setup } from "./helpers.js";

async function connect(config: ServerConfig): Promise<Client> {
  const server = createServer(config, await loadCapabilities());
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "codex-mcp-test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

afterEach(() => {
  delete process.env.CODEX_MCP_INNER;
});

describe("MCP server", () => {
  it("publishes every capability and codex_continue as read-only tools with titles", async () => {
    const { config } = await setup();
    const { tools } = await (await connect(config)).listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    expect([...byName.keys()].sort()).toEqual(["codebase_scout", "codex_agent", "codex_continue", "docs_research"]);
    expect(byName.get("codebase_scout")?.title).toBe("Codebase scout");
    expect(byName.get("codex_continue")?.title).toBe("Continue Codex session");
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      const efforts = ["codebase_scout", "docs_research"].includes(tool.name) ? ["low", "high", "max"] : [...EFFORTS];
      expect(tool.inputSchema.properties?.effort).toMatchObject({ enum: efforts });
    }
    expect(byName.get("docs_research")?.inputSchema.properties?.scope).toMatchObject({
      enum: ["current", "history", "all"],
    });
    expect(byName.get("codebase_scout")?.outputSchema?.properties).toHaveProperty("data");
    expect(byName.get("codex_agent")?.outputSchema?.properties).not.toHaveProperty("data");
  });

  it("publishes no tools inside a codex-mcp run", async () => {
    process.env.CODEX_MCP_INNER = "1";
    const { config } = await setup();
    const client = await connect(config);
    const tools = await client.listTools().then(
      (result) => result.tools,
      () => [],
    );
    expect(tools).toEqual([]);
  });

  it("answers invalid arguments with isError and does not start Codex", async () => {
    const { dir, config, launches } = await setup();
    const client = await connect(config);
    const result = await client.callTool({
      name: "codebase_scout",
      arguments: { query: "q", workdir: dir, effort: "bogus" },
    });
    expect(result.isError).toBe(true);
    expect(await launches()).toEqual([]);
  });

  it("returns structured content and sends each step as a progress notification", async () => {
    const { dir, config } = await setup();
    const client = await connect(config);
    const messages: (string | undefined)[] = [];
    const result = await client.callTool(
      { name: "codebase_scout", arguments: { query: "q", workdir: dir } },
      { onprogress: (progress) => messages.push(progress.message) },
    );

    expect(result.structuredContent).toMatchObject({ status: "success", data: { locations: [{ line: 3 }] } });
    expect(messages).toEqual(["shell · rg", "codegraph · find_callers", "codegraph · find_callers"]);
  });

  it("sends no progress notifications when they are turned off", async () => {
    const { config } = await setup({ progress: false });
    const client = await connect(config);
    const messages: (string | undefined)[] = [];
    await client.callTool(
      { name: "codex_agent", arguments: { task: "найди" } },
      { onprogress: (progress) => messages.push(progress.message) },
    );
    expect(messages).toEqual([]);
  });
});
