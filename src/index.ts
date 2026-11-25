#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { loadConfig } from "./config.js";
import { loadCapabilities } from "./loader.js";
import { createServer } from "./server.js";
import { pruneSessions } from "./sessions.js";

const config = loadConfig();
const capabilities = await loadCapabilities();
await pruneSessions(config.stateDir, config.sessionRetentionDays);
serveStdio(() => createServer(config, capabilities));
