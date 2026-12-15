import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { EFFORTS, type Effort } from "./capability.js";

const settings = z.object({
  CODEX_MCP_CODEX_PATH: z.string().min(1).default("codex"),
  CODEX_MCP_CODEX_HOME: z.string().refine(isAbsolute, "must be an absolute path").optional(),
  CODEX_MCP_DEFAULT_MODEL: z.string().min(1).default("gpt-6.2-sol"),
  CODEX_MCP_DEFAULT_EFFORT: z.enum(EFFORTS).default("medium"),
  CODEX_MCP_ALLOWED_MODELS: z.string().optional(),
  CODEX_MCP_DISABLED_MCP_SERVERS: z.string().optional(),
  CODEX_MCP_DISABLED_PLUGINS: z.string().optional(),
  CODEX_MCP_HARD_LIMIT_SECONDS: z.coerce.number().int().positive().default(900),
  CODEX_MCP_MAX_CONCURRENT: z.coerce.number().int().positive().default(4),
  CODEX_MCP_SESSION_RETENTION_DAYS: z.coerce.number().int().positive().default(7),
  // The Codex app receives MCP progress notifications but does not display them, so they are off by default.
  CODEX_MCP_PROGRESS: z.enum(["0", "1"]).default("0"),
});

export interface ServerConfig {
  readonly codexPath: string;
  /** CODEX_HOME of inner runs, for example a minimal one without the user's AGENTS.md and skills; null keeps the user's own. */
  readonly codexHome: string | null;
  readonly defaultModel: string;
  readonly defaultEffort: Effort;
  /** null allows every model that Codex knows. */
  readonly allowedModels: readonly string[] | null;
  /** MCP servers of the user's Codex config that inner runs switch off. */
  readonly disabledMcpServers: readonly string[];
  /** Plugins of the user's Codex config, as `name@marketplace`, that inner runs switch off. */
  readonly disabledPlugins: readonly string[];
  readonly hardLimitSeconds: number;
  readonly maxConcurrent: number;
  readonly sessionRetentionDays: number;
  readonly progress: boolean;
  /** Queue slots and sessions.jsonl shared by every server instance of the user. */
  readonly stateDir: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const parsed = settings.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid codex-mcp settings:\n${z.prettifyError(parsed.error)}`);
  }
  const values = parsed.data;
  const allowedModels = parseList(values.CODEX_MCP_ALLOWED_MODELS);
  return {
    codexPath: values.CODEX_MCP_CODEX_PATH,
    codexHome: values.CODEX_MCP_CODEX_HOME ?? null,
    defaultModel: values.CODEX_MCP_DEFAULT_MODEL,
    defaultEffort: values.CODEX_MCP_DEFAULT_EFFORT,
    allowedModels: allowedModels.length ? allowedModels : null,
    disabledMcpServers: parseList(values.CODEX_MCP_DISABLED_MCP_SERVERS),
    disabledPlugins: parseList(values.CODEX_MCP_DISABLED_PLUGINS),
    hardLimitSeconds: values.CODEX_MCP_HARD_LIMIT_SECONDS,
    maxConcurrent: values.CODEX_MCP_MAX_CONCURRENT,
    sessionRetentionDays: values.CODEX_MCP_SESSION_RETENTION_DAYS,
    progress: values.CODEX_MCP_PROGRESS === "1",
    stateDir: join(homedir(), ".cache", "codex-mcp"),
  };
}

/** Items of a comma-separated setting without blanks. */
function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}
