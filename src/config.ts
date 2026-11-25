import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { EFFORTS, type Effort } from "./capability.js";

const settings = z.object({
  CODEX_MCP_CODEX_PATH: z.string().min(1).default("codex"),
  CODEX_MCP_DEFAULT_MODEL: z.string().min(1).default("gpt-6.2-sol"),
  CODEX_MCP_DEFAULT_EFFORT: z.enum(EFFORTS).default("medium"),
  CODEX_MCP_ALLOWED_MODELS: z.string().optional(),
  CODEX_MCP_HARD_LIMIT_SECONDS: z.coerce.number().int().positive().default(900),
  CODEX_MCP_MAX_CONCURRENT: z.coerce.number().int().positive().default(4),
  CODEX_MCP_SESSION_RETENTION_DAYS: z.coerce.number().int().positive().default(7),
  // The Codex app receives MCP progress notifications but does not display them, so they are off by default.
  CODEX_MCP_PROGRESS: z.enum(["0", "1"]).default("0"),
});

export interface ServerConfig {
  readonly codexPath: string;
  readonly defaultModel: string;
  readonly defaultEffort: Effort;
  /** null allows every model that Codex knows. */
  readonly allowedModels: readonly string[] | null;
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
  const allowedModels = values.CODEX_MCP_ALLOWED_MODELS?.split(",")
    .map((model) => model.trim())
    .filter((model) => model !== "");
  return {
    codexPath: values.CODEX_MCP_CODEX_PATH,
    defaultModel: values.CODEX_MCP_DEFAULT_MODEL,
    defaultEffort: values.CODEX_MCP_DEFAULT_EFFORT,
    allowedModels: allowedModels?.length ? allowedModels : null,
    hardLimitSeconds: values.CODEX_MCP_HARD_LIMIT_SECONDS,
    maxConcurrent: values.CODEX_MCP_MAX_CONCURRENT,
    sessionRetentionDays: values.CODEX_MCP_SESSION_RETENTION_DAYS,
    progress: values.CODEX_MCP_PROGRESS === "1",
    stateDir: join(homedir(), ".cache", "codex-mcp"),
  };
}
