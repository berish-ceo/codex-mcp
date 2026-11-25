import { describe, expect, it } from "vitest";
import { stepLabel } from "../src/codex.js";

describe("stepLabel", () => {
  it("names the program of a shell command with or without quotes", () => {
    const label = (command: string) => stepLabel({ id: "1", type: "command_execution", command });
    expect(label("/bin/zsh -lc 'rg -n reconnect src'")).toBe("shell · rg");
    expect(label("/bin/zsh -lc pwd")).toBe("shell · pwd");
    expect(label('/bin/bash -c "/usr/bin/sed -n 1,5p a.ts"')).toBe("shell · sed");
  });

  it("names MCP calls by server and tool and skips other items", () => {
    expect(stepLabel({ id: "1", type: "mcp_tool_call", server: "codegraph", tool: "find_callers" })).toBe(
      "codegraph · find_callers",
    );
    expect(stepLabel({ id: "1", type: "agent_message", text: "готово" })).toBeNull();
    expect(stepLabel({ id: "1", type: "error" })).toBeNull();
  });
});
