import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename } from "node:path";
import { McpServer, type ServerContext } from "@modelcontextprotocol/server";
import type { Capability } from "./capability.js";
import { INNER_MARKER, RUN_DIR_PREFIX } from "./codex.js";
import type { ServerConfig } from "./config.js";
import { type CallContext, continueInput, continueSession, responseSchema, runCapability, toolInput } from "./run.js";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  version: string;
};

export function createServer(config: ServerConfig, capabilities: readonly Capability[]): McpServer {
  const server = new McpServer({ name: "codex-mcp", version });
  // Inside a codex-mcp run the server publishes nothing, which breaks recursion.
  if (isInnerRun()) return server;

  for (const capability of capabilities) {
    server.registerTool(
      capability.name,
      {
        title: capability.title,
        description: capability.description,
        inputSchema: toolInput(capability),
        outputSchema: responseSchema(capability.data),
        annotations: { readOnlyHint: true },
      },
      (args, ctx) => runCapability(capability, args, callContext(config, ctx)),
    );
  }
  server.registerTool(
    "codex_continue",
    {
      title: "Continue Codex session",
      description:
        "Продолжает беседу любого инструмента codex-mcp по session_id из его ответа: уточнение, следующий вопрос, проверка вывода. " +
        "Беседа идёт с исходным рабочим каталогом и только для чтения. Сколько дней хранятся беседы, задаёт настройка сервера.",
      inputSchema: continueInput,
      outputSchema: responseSchema(),
      annotations: { readOnlyHint: true },
    },
    (args, ctx) => continueSession(args, capabilities, callContext(config, ctx)),
  );
  return server;
}

export function isInnerRun(): boolean {
  return process.env[INNER_MARKER] === "1" || basename(tmpdir()).startsWith(RUN_DIR_PREFIX);
}

function callContext(config: ServerConfig, ctx: ServerContext): CallContext {
  const progressToken = ctx.mcpReq._meta?.progressToken;
  let progress = 0;
  return {
    config,
    signal: ctx.mcpReq.signal,
    onStep: (label) => {
      if (!config.progress || progressToken === undefined) return;
      progress += 1;
      ctx.mcpReq
        .notify({ method: "notifications/progress", params: { progressToken, progress, message: label } })
        .catch(() => {});
    },
  };
}
