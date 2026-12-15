import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { ServerConfig } from "../src/config.js";

export const SESSION = "11111111-1111-4111-8111-111111111111";

export interface Launch {
  pid: number;
  args: string[];
  cwd: string;
  inner: string | undefined;
  tmpdir: string;
  prompt: string;
}

/** A temporary directory, a config that runs the fake Codex, and the launches it recorded. */
export async function setup(overrides: Partial<ServerConfig> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "codex-mcp-test-"));
  const log = join(dir, "codex.log");
  // The fake Codex inherits the environment of the server, which is this test process.
  process.env.FAKE_CODEX_LOG = log;
  const config: ServerConfig = {
    codexPath: new URL("./fake-codex.mjs", import.meta.url).pathname,
    codexHome: null,
    defaultModel: "gpt-6.2-sol",
    defaultEffort: "medium",
    allowedModels: null,
    disabledMcpServers: [],
    disabledPlugins: [],
    hardLimitSeconds: 900,
    maxConcurrent: 4,
    sessionRetentionDays: 7,
    progress: true,
    stateDir: join(dir, "state"),
    ...overrides,
  };
  const launches = async (): Promise<Launch[]> => {
    const text = await readFile(log, "utf8").catch(() => "");
    return text
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as Launch);
  };
  return { dir, config, launches };
}

export async function waitFor<T>(read: () => Promise<T | undefined>, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await sleep(50);
  }
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
