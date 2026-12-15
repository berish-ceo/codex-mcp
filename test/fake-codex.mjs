#!/usr/bin/env node
// Stand-in for the Codex CLI: prints `codex exec --json` events chosen by trigger words in the prompt.
import { appendFileSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const args = process.argv.slice(2);
if (args[0] === "mcp") {
  // `codex mcp list --json` for the startup check of switched-off MCP servers.
  process.stdout.write(
    JSON.stringify([
      { name: "node_repl", enabled: true },
      { name: "codegraph", enabled: true },
    ]),
  );
  process.exit(0);
}
const prompt = readFileSync(0, "utf8");
const has = (word) => prompt.includes(word);
const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const fail = () => {
  const message = JSON.stringify({ error: { type: "invalid_request_error", message: "The model is not supported" } });
  emit({ type: "error", message });
  emit({ type: "turn.failed", error: { message } });
  process.exit(1);
};
const sessionId = args.includes("resume") ? args[args.length - 2] : "11111111-1111-4111-8111-111111111111";
const schema = JSON.parse(readFileSync(args[args.indexOf("--output-schema") + 1], "utf8"));
const wantsData = schema.properties.data.anyOf !== undefined;
appendFileSync(
  process.env.FAKE_CODEX_LOG,
  `${JSON.stringify({ pid: process.pid, args, cwd: process.cwd(), inner: process.env.CODEX_MCP_INNER, tmpdir: process.env.TMPDIR, codexHome: process.env.CODEX_HOME, prompt })}\n`,
);

emit({ type: "thread.started", thread_id: sessionId });
emit({ type: "turn.started" });
emit({ type: "item.completed", item: { id: "item_0", type: "error", message: "warning that is not a step" } });
if (has("TRIGGER_FAIL_EARLY")) fail();
if (args[args.indexOf("-m") + 1].includes("broken")) fail();
if (has("TRIGGER_NOTHING")) await sleep(30_000);
const command = { id: "item_1", type: "command_execution", command: "/bin/zsh -lc 'rg reconnect src'" };
emit({ type: "item.started", item: command });
emit({ type: "item.completed", item: { ...command, exit_code: 0 } });
for (const id of ["item_2", "item_3"]) {
  emit({ type: "item.completed", item: { id, type: "mcp_tool_call", server: "codegraph", tool: "find_callers" } });
}
if (has("TRIGGER_WEB_SEARCH")) {
  const search = { id: "item_7", type: "web_search", query: "" };
  emit({ type: "item.started", item: search });
  emit({ type: "item.completed", item: { ...search, query: "nats latest version" } });
}
emit({ type: "item.completed", item: { id: "item_4", type: "agent_message", text: "Ищу места переподключения." } });
if (has("TRIGGER_SLOW")) await sleep(30_000);
if (has("TRIGGER_DELAY")) await sleep(2000);
if (has("TRIGGER_FAIL_AFTER_TEXT")) {
  emit({ type: "item.completed", item: { id: "item_5", type: "agent_message", text: "half report" } });
  fail();
}
const result = {
  status: "success",
  content: has("TRIGGER_LARGE") ? "x".repeat(200_000) : has("TRIGGER_RESULT_BEFORE_LIMIT") ? "saved report" : "done",
  error: null,
  data: wantsData ? { locations: [{ path: "src/a.ts", line: 3 }] } : null,
};
if (has("TRIGGER_AGENT_PARTIAL"))
  Object.assign(result, { status: "partial", content: "verified files", error: "incomplete" });
if (has("TRIGGER_INVALID_DATA")) result.data = { locations: "nowhere" };
const text = has("TRIGGER_NOT_JSON") ? "plain text answer" : JSON.stringify(result);
emit({ type: "item.completed", item: { id: "item_6", type: "agent_message", text } });
if (has("TRIGGER_RESULT_BEFORE_LIMIT")) await sleep(30_000);
emit({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } });
