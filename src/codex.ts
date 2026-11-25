// Everything about the Codex CLI lives here: flags, the process, and `codex exec --json` events.
import { spawn } from "node:child_process";
import { basename } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import type { Effort } from "./capability.js";

/** Environment marker of inner runs. A codex-mcp server that sees it publishes no tools. */
export const INNER_MARKER = "CODEX_MCP_INNER";
/**
 * Prefix of the per-run directory that the inner Codex gets as TMPDIR. Codex starts MCP servers with only a few
 * variables (HOME, PATH, TMPDIR and some more), so the marker above never reaches a nested codex-mcp, but TMPDIR does.
 */
export const RUN_DIR_PREFIX = "codex-mcp-run-";

const KILL_GRACE_MS = 3000;
const STDERR_TAIL_CHARS = 4000;

export interface CodexRun {
  readonly prompt: string;
  readonly cwd: string;
  readonly runDir: string;
  readonly model: string;
  readonly effort: Effort;
  readonly outputSchemaPath: string;
  readonly resumeSessionId?: string;
}

export interface CodexOutcome {
  readonly sessionId: string | null;
  /** Text of the last agent message: the structured result, or the last commentary when the turn did not finish. */
  readonly lastMessage: string | null;
  /** Readable label of every tool call in the order the agent made them. */
  readonly steps: readonly string[];
  readonly completed: boolean;
  /** Why the turn did not complete; null when it completed. */
  readonly failure: string | null;
}

const codexEvent = z.object({
  type: z.string(),
  thread_id: z.string().optional(),
  message: z.string().optional(),
  error: z.object({ message: z.string() }).optional(),
  item: z
    .object({
      id: z.string(),
      type: z.string(),
      text: z.string().optional(),
      command: z.string().optional(),
      server: z.string().optional(),
      tool: z.string().optional(),
      query: z.string().optional(),
    })
    .optional(),
});
type CodexItem = NonNullable<z.infer<typeof codexEvent>["item"]>;

const apiError = z.object({ error: z.object({ message: z.string() }) });

export function buildCodexArgs(run: CodexRun): string[] {
  const common = [
    "--json",
    "--skip-git-repo-check",
    "-m",
    run.model,
    "-c",
    `model_reasoning_effort="${run.effort}"`,
    "-c",
    "notify=[]",
    "--output-schema",
    run.outputSchemaPath,
  ];
  if (run.resumeSessionId !== undefined) {
    // `exec resume` has neither -s nor -C: the sandbox comes from config and the working directory from the process.
    return ["exec", "resume", ...common, "-c", 'sandbox_mode="read-only"', run.resumeSessionId, "-"];
  }
  return ["exec", ...common, "-s", "read-only", "-C", run.cwd, "-"];
}

export function stepLabel(item: CodexItem): string | null {
  switch (item.type) {
    case "command_execution":
      return `shell · ${commandName(item.command ?? "")}`;
    case "mcp_tool_call":
      return `${item.server} · ${item.tool}`;
    case "web_search":
      return `web search · ${(item.query ?? "").slice(0, 60)}`;
    case "file_change":
      return "file change";
    default:
      return null;
  }
}

function commandName(command: string): string {
  // Codex reports commands wrapped as `/bin/zsh -lc '<command>'` or `/bin/zsh -lc pwd`; the program name is enough
  // for a summary.
  const wrapped = command.match(/^\S+ -l?c ([\s\S]+)$/)?.[1];
  const inner = wrapped?.match(/^(['"])([\s\S]*)\1$/)?.[2] ?? wrapped ?? command;
  return basename(inner.trim().split(/\s+/)[0] ?? "");
}

function readableError(message: string): string {
  try {
    const parsed = apiError.safeParse(JSON.parse(message));
    return parsed.success ? parsed.data.error.message : message;
  } catch {
    return message;
  }
}

function parseEvent(line: string): z.infer<typeof codexEvent> | null {
  try {
    const parsed = codexEvent.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Run one Codex turn and stop the process when `signal` aborts. */
export async function runCodex(
  codexPath: string,
  run: CodexRun,
  signal: AbortSignal,
  onStep: (label: string) => void,
): Promise<CodexOutcome> {
  const child = spawn(codexPath, buildCodexArgs(run), {
    cwd: run.cwd,
    env: { ...process.env, [INNER_MARKER]: "1", TMPDIR: run.runDir },
  });
  const finished = new Promise<{ code: number | null; signal: string | null; error?: Error }>((resolve) => {
    child.once("error", (error) => resolve({ code: null, signal: null, error }));
    child.once("close", (code, exitSignal) => resolve({ code, signal: exitSignal }));
  });

  let killTimer: NodeJS.Timeout | undefined;
  const stop = () => {
    child.kill("SIGTERM");
    killTimer = setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS);
  };
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();

  // Codex may exit before reading the prompt; the exit status then explains why.
  child.stdin.on("error", () => {});
  child.stdin.end(run.prompt);
  let stderrTail = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString()).slice(-STDERR_TAIL_CHARS);
  });

  let sessionId: string | null = null;
  let lastMessage: string | null = null;
  let completed = false;
  let turnFailure: string | null = null;
  // Codex also reports retried stream errors this way, so only an unfinished turn turns it into the failure.
  let lastError: string | null = null;
  const steps: string[] = [];
  const seenItems = new Set<string>();

  for await (const line of createInterface({ input: child.stdout })) {
    const event = parseEvent(line);
    if (event === null) continue;
    if (event.type === "thread.started" && event.thread_id) sessionId = event.thread_id;
    if (event.type === "turn.completed") completed = true;
    if (event.type === "turn.failed") turnFailure = readableError(event.error?.message ?? "Codex turn failed");
    if (event.type === "error" && event.message) lastError = readableError(event.message);
    const item = event.item;
    if (item === undefined) continue;
    if (item.type === "agent_message" && event.type === "item.completed" && item.text !== undefined) {
      lastMessage = item.text;
    }
    const label = stepLabel(item);
    if (label !== null && !seenItems.has(item.id)) {
      seenItems.add(item.id);
      steps.push(label);
      onStep(label);
    }
  }

  const exit = await finished;
  clearTimeout(killTimer);
  signal.removeEventListener("abort", stop);

  let failure: string | null = null;
  if (!completed) {
    const exitReason = exit.error
      ? `cannot start Codex CLI "${codexPath}": ${exit.error.message}`
      : `Codex exited with ${exit.code === null ? `signal ${exit.signal}` : `code ${exit.code}`}`;
    failure = turnFailure ?? lastError ?? exitReason;
    if (turnFailure === null && lastError === null && !signal.aborted) {
      console.error(`codex-mcp: ${exitReason}; last stderr:\n${stderrTail}`);
    }
  }
  return { sessionId, lastMessage, steps, completed, failure };
}
