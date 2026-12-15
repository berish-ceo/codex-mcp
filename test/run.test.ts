import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import scout from "../src/capabilities/codebase-scout.js";
import agent from "../src/capabilities/codex-agent.js";
import type { Capability } from "../src/capability.js";
import type { CodexOutcome } from "../src/codex.js";
import type { ServerConfig } from "../src/config.js";
import { acquireSlot } from "../src/queue.js";
import { continueSession, interpret, runCapability } from "../src/run.js";
import { isAlive, SESSION, setup, waitFor } from "./helpers.js";

function call(
  capability: Capability,
  args: Record<string, unknown>,
  config: ServerConfig,
  signal = new AbortController().signal,
  steps: string[] = [],
) {
  return runCapability(capability, args, { config, signal, onStep: (label) => steps.push(label) });
}

describe("runCapability", () => {
  it("returns the answer with data, steps and the session, and runs Codex read-only in the project", async () => {
    const { dir, config, launches } = await setup();
    const steps: string[] = [];
    const response = await call(scout, { query: "где переподключение?", workdir: dir }, config, undefined, steps);

    expect(response.isError).toBeUndefined();
    expect(response.structuredContent).toMatchObject({
      status: "success",
      content: "done",
      error: null,
      session_id: SESSION,
      capability: "codebase_scout",
      model: "opencode-go/deepseek-v4.1-flash",
      steps: ["shell · rg", "codegraph · find_callers ×2"],
      data: { locations: [{ path: "src/a.ts", line: 3 }] },
    });
    expect(response.content[0]?.text).toBe(
      `done\n\nШаги: shell · rg, codegraph · find_callers ×2\nsession_id: ${SESSION}`,
    );
    expect(steps).toEqual(["shell · rg", "codegraph · find_callers", "codegraph · find_callers"]);

    const [launch] = await launches();
    expect(launch?.args).toEqual([
      "exec",
      "--json",
      "--skip-git-repo-check",
      "-m",
      "opencode-go/deepseek-v4.1-flash",
      "-c",
      'model_reasoning_effort="low"',
      "-c",
      "notify=[]",
      "--output-schema",
      expect.any(String),
      "-s",
      "read-only",
      "-C",
      dir,
      "-",
    ]);
    expect(launch?.cwd).toBe(await realpath(dir));
    expect(launch?.inner).toBe("1");
    expect(basename(launch?.tmpdir ?? "")).toMatch(/^codex-mcp-run-/);
    expect(existsSync(launch?.tmpdir ?? "")).toBe(false);
    expect(launch?.prompt).toContain("около 90 секунд");
    expect(launch?.prompt).toContain("Глубина (low)");
    expect(launch?.prompt).toContain("не длиннее 500 слов");
    expect(launch?.prompt).toContain("Вопрос: где переподключение?");
  });

  it("runs Codex with the configured CODEX_HOME and gives high effort the longer budget without a word limit", async () => {
    const { dir, config, launches } = await setup({ codexHome: "/opt/codex-mcp-home" });
    await call(scout, { query: "где?", workdir: dir, effort: "high" }, config);

    const [launch] = await launches();
    expect(launch?.codexHome).toBe("/opt/codex-mcp-home");
    expect(launch?.prompt).toContain("около 300 секунд");
    expect(launch?.prompt).not.toContain("не длиннее");
  });

  it("starts without workdir in an empty run directory and applies call options", async () => {
    const { config, launches } = await setup();
    const response = await call(agent, { task: "найди", model: "gpt-6-luna", effort: "high", timeout: 60 }, config);

    expect(response.structuredContent).toMatchObject({ status: "success", model: "gpt-6-luna" });
    expect(response.structuredContent).not.toHaveProperty("data");
    const [launch] = await launches();
    expect(launch?.args).toContain('model_reasoning_effort="high"');
    expect(basename(launch?.cwd ?? "")).toBe("workdir");
    expect(basename(dirname(launch?.cwd ?? ""))).toMatch(/^codex-mcp-run-/);
    expect(launch?.prompt).toContain("около 60 секунд");
  });

  it("gives only codex_agent web search and switches off the configured MCP servers and plugins", async () => {
    const { dir, config, launches } = await setup({
      disabledMcpServers: ["node_repl"],
      disabledPlugins: ["browser@openai-bundled"],
    });
    const response = await call(agent, { task: "TRIGGER_WEB_SEARCH найди" }, config);
    await call(scout, { query: "где?", workdir: dir }, config);

    expect(response.structuredContent?.steps).toContain("web search · nats latest version");
    const [agentLaunch, scoutLaunch] = await launches();
    const switchedOff = ["mcp_servers.node_repl.enabled=false", "plugins.browser@openai-bundled.enabled=false"];
    expect(agentLaunch?.args).toEqual(expect.arrayContaining(['web_search="live"', ...switchedOff]));
    expect(scoutLaunch?.args).toEqual(expect.arrayContaining(switchedOff));
    expect(scoutLaunch?.args).not.toContain('web_search="live"');
    expect(scoutLaunch?.prompt).toContain("MCP-инструменты вызывай только для чтения и поиска");
  });

  it("retries on the fallback model when the default model gives no answer", async () => {
    const { dir, config, launches } = await setup();
    const shaky = { ...scout, defaults: { ...scout.defaults, model: "broken-model" } };
    const response = await call(shaky, { query: "где?", workdir: dir }, config);
    expect(response.structuredContent).toMatchObject({ status: "success", model: "gpt-6-luna" });

    const explicit = await call(shaky, { query: "где?", workdir: dir, model: "broken-model" }, config);
    expect(explicit.structuredContent).toMatchObject({ status: "failed", model: "broken-model" });
    const models = (await launches()).map((launch) => launch.args[launch.args.indexOf("-m") + 1]);
    expect(models).toEqual(["broken-model", "gpt-6-luna", "broken-model"]);
  });

  it("treats timeout as a recommendation that does not cut off the answer", async () => {
    const { config } = await setup();
    const response = await call(agent, { task: "TRIGGER_DELAY", timeout: 1 }, config);
    expect(response.structuredContent).toMatchObject({ status: "success", content: "done" });
  });

  it("keeps the saved report when the hard limit stops the process", async () => {
    const { config, launches } = await setup({ hardLimitSeconds: 1 });
    const response = await call(agent, { task: "TRIGGER_RESULT_BEFORE_LIMIT" }, config);

    expect(response.structuredContent).toMatchObject({ status: "partial", error: "time limit 1s reached" });
    expect(response.content[0]?.text.startsWith("PARTIAL (time limit 1s reached):\nsaved report")).toBe(true);
    const [launch] = await launches();
    expect(isAlive(launch?.pid ?? 0)).toBe(false);
  });

  it("reports FALLBACK_REQUIRED when the hard limit comes before any answer", async () => {
    const { config } = await setup({ hardLimitSeconds: 1 });
    const response = await call(agent, { task: "TRIGGER_NOTHING" }, config);

    expect(response.isError).toBe(true);
    expect(response.structuredContent).toMatchObject({ status: "failed", content: "", session_id: SESSION });
    expect(response.content[0]?.text).toContain(
      `FALLBACK_REQUIRED: time limit 1s reached. No answer text was available; session_id=${SESSION}.`,
    );
  });

  it("returns partial text or FALLBACK_REQUIRED when the turn fails", async () => {
    const { config } = await setup();
    const failed = await call(agent, { task: "TRIGGER_FAIL_EARLY" }, config);
    expect(failed.isError).toBe(true);
    expect(failed.content[0]?.text.startsWith("FALLBACK_REQUIRED: The model is not supported.")).toBe(true);

    const partial = await call(agent, { task: "TRIGGER_FAIL_AFTER_TEXT" }, config);
    expect(partial.isError).toBeUndefined();
    expect(partial.content[0]?.text.startsWith("PARTIAL (The model is not supported):\nhalf report")).toBe(true);
  });

  it("keeps the content of a structured partial answer", async () => {
    const { config } = await setup();
    const response = await call(agent, { task: "TRIGGER_AGENT_PARTIAL" }, config);
    expect(response.content[0]?.text.startsWith("PARTIAL (incomplete):\nverified files")).toBe(true);
  });

  it("does not report an answer that breaks the schema as a success", async () => {
    const { dir, config } = await setup();
    const invalidData = await call(scout, { query: "TRIGGER_INVALID_DATA", workdir: dir }, config);
    expect(invalidData.structuredContent).toMatchObject({
      status: "partial",
      content: "done",
      error: "Codex returned an invalid structured response",
      data: null,
    });
    const plainText = await call(agent, { task: "TRIGGER_NOT_JSON" }, config);
    expect(plainText.structuredContent).toMatchObject({ status: "partial", content: "plain text answer" });
  });

  it("passes a large answer through the event stream", async () => {
    const { config } = await setup();
    const response = await call(agent, { task: "TRIGGER_LARGE" }, config);
    expect(response.structuredContent?.content).toBe("x".repeat(200_000));
  });

  it("reports a missing Codex CLI as FALLBACK_REQUIRED", async () => {
    const { dir, config } = await setup();
    const response = await call(agent, { task: "найди" }, { ...config, codexPath: join(dir, "missing-codex") });
    expect(response.isError).toBe(true);
    expect(response.content[0]?.text).toMatch(/^FALLBACK_REQUIRED: cannot start Codex CLI ".*missing-codex": .*ENOENT/);
  });

  it("rejects a disallowed model or a bad workdir without starting Codex", async () => {
    const { dir, config, launches } = await setup({ allowedModels: ["gpt-6-luna"] });
    const disallowed = await call(scout, { query: "q", workdir: dir }, config);
    expect(disallowed).toMatchObject({ isError: true });
    expect(disallowed.content[0]?.text).toContain("Model opencode-go/deepseek-v4.1-flash is not allowed");

    const relative = await call(scout, { query: "q", workdir: "src", model: "gpt-6-luna" }, config);
    expect(relative.content[0]?.text).toContain("absolute path");
    const missing = await call(scout, { query: "q", workdir: join(dir, "missing"), model: "gpt-6-luna" }, config);
    expect(missing.content[0]?.text).toContain("not an existing directory");
    expect(await launches()).toEqual([]);
  });

  it("stops the Codex process when the client cancels", async () => {
    const { config, launches } = await setup();
    const controller = new AbortController();
    const pending = call(agent, { task: "TRIGGER_SLOW" }, config, controller.signal);
    const launch = await waitFor(async () => (await launches())[0]);
    controller.abort();
    const response = await pending;

    expect(response.structuredContent?.error).toBe("cancelled by the client");
    expect(isAlive(launch.pid)).toBe(false);
  });

  it("counts waiting in the queue toward the hard limit", async () => {
    const { config, launches } = await setup({ hardLimitSeconds: 1, maxConcurrent: 1 });
    const release = await acquireSlot(join(config.stateDir, "slots"), 1, new AbortController().signal);
    const response = await call(agent, { task: "найди" }, config);
    await release();

    expect(response.isError).toBe(true);
    expect(response.structuredContent).toMatchObject({ status: "failed", error: "time limit 1s reached" });
    expect(await launches()).toEqual([]);
  });
});

describe("continueSession", () => {
  it("resumes read-only in the original workdir with the session's model and effort", async () => {
    const { dir, config, launches } = await setup();
    const context = { config, signal: new AbortController().signal, onStep: () => {} };
    await call(scout, { query: "где переподключение?", workdir: dir, effort: "high" }, config);
    const response = await continueSession({ session_id: SESSION, message: "а где это вызывается?" }, [scout], context);

    expect(response.structuredContent).toMatchObject({
      status: "success",
      capability: "codebase_scout",
      data: { locations: [{ path: "src/a.ts", line: 3 }] },
    });
    const resumed = (await launches())[1];
    expect(resumed?.args).toEqual([
      "exec",
      "resume",
      "--json",
      "--skip-git-repo-check",
      "-m",
      "opencode-go/deepseek-v4.1-flash",
      "-c",
      'model_reasoning_effort="high"',
      "-c",
      "notify=[]",
      "--output-schema",
      expect.any(String),
      "-c",
      'sandbox_mode="read-only"',
      SESSION,
      "-",
    ]);
    expect(resumed?.cwd).toBe(await realpath(dir));
    expect(resumed?.prompt).toContain("около 300 секунд");
    expect(resumed?.prompt).toContain("а где это вызывается?");
  });

  it("rejects an explicit effort that the session's tool does not accept", async () => {
    const { dir, config, launches } = await setup();
    const context = { config, signal: new AbortController().signal, onStep: () => {} };
    await call(scout, { query: "где?", workdir: dir }, config);
    const response = await continueSession(
      { session_id: SESSION, message: "дальше", effort: "medium" },
      [scout],
      context,
    );

    expect(response.isError).toBe(true);
    expect(response.content[0]?.text).toContain("Effort medium is not available for codebase_scout");
    expect(await launches()).toHaveLength(1);
  });

  it("keeps web search when it resumes a codex_agent conversation", async () => {
    const { config, launches } = await setup();
    const context = { config, signal: new AbortController().signal, onStep: () => {} };
    await call(agent, { task: "найди" }, config);
    await continueSession({ session_id: SESSION, message: "а ещё?" }, [agent], context);

    const resumed = (await launches())[1];
    expect(resumed?.args.slice(0, 2)).toEqual(["exec", "resume"]);
    expect(resumed?.args).toContain('web_search="live"');
  });

  it("resumes a session without workdir in a new empty directory", async () => {
    const { config, launches } = await setup();
    const context = { config, signal: new AbortController().signal, onStep: () => {} };
    await call(agent, { task: "найди" }, config);
    await continueSession({ session_id: SESSION, message: "дальше" }, [agent], context);
    const resumed = (await launches())[1];
    expect(basename(resumed?.cwd ?? "")).toBe("workdir");
  });

  it("rejects an unknown session", async () => {
    const { config, launches } = await setup();
    const context = { config, signal: new AbortController().signal, onStep: () => {} };
    const response = await continueSession({ session_id: "missing", message: "дальше" }, [agent], context);
    expect(response.isError).toBe(true);
    expect(response.content[0]?.text).toContain("unknown");
    expect(await launches()).toEqual([]);
  });
});

describe("interpret", () => {
  it("never reports an invalid agent result as a success", () => {
    const messages = [
      "not-json",
      "[]",
      "{}",
      JSON.stringify({ status: "success", content: "", error: null, data: null }),
      JSON.stringify({ status: "success", content: "plausible", error: "Missing article", data: null }),
    ];
    for (const lastMessage of messages) {
      const outcome: CodexOutcome = { sessionId: null, lastMessage, steps: [], completed: true, failure: null };
      const verdict = interpret(outcome, null, undefined);
      expect(verdict.status).not.toBe("success");
      expect(verdict.error).toBeTruthy();
    }
  });
});
