#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { keepKnownMcpServers } from "./codex.js";
import { loadConfig } from "./config.js";
import { loadCapabilities } from "./loader.js";
import { createServer, isInnerRun } from "./server.js";
import { pruneSessions } from "./sessions.js";

const settings = loadConfig();
// A server inside a codex-mcp run publishes no tools, so it skips the check that takes about a second.
const config = isInnerRun() ? settings : await keepKnownMcpServers(settings);
const capabilities = await loadCapabilities();
await pruneSessions(config.stateDir, config.sessionRetentionDays);
serveStdio(() => createServer(config, capabilities));
