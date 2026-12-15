// Direct capability run without an MCP client: node dist/cli.js <name> --input '<json>'.
import { parseArgs } from "node:util";
import { z } from "zod";
import { keepKnownMcpServers } from "./codex.js";
import { loadConfig } from "./config.js";
import { loadCapabilities } from "./loader.js";
import { runCapability, toolInput } from "./run.js";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { input: { type: "string", default: "{}" } },
});
const config = await keepKnownMcpServers(loadConfig());
const capabilities = await loadCapabilities();
const capability = capabilities.find((candidate) => candidate.name === positionals[0]);
if (capability === undefined) {
  const names = capabilities.map((candidate) => candidate.name).join(", ");
  console.error(`Usage: pnpm capability <name> --input '<json>'. Capabilities: ${names}`);
  process.exit(2);
}

let input: unknown;
try {
  input = JSON.parse(values.input);
} catch {
  console.error("--input must be JSON");
  process.exit(2);
}
const parsed = toolInput(capability).safeParse(input);
if (!parsed.success) {
  console.error(z.prettifyError(parsed.error));
  process.exit(2);
}

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
const response = await runCapability(capability, parsed.data, {
  config,
  signal: controller.signal,
  onStep: (label) => console.error(`· ${label}`),
});
console.log(
  response.structuredContent ? JSON.stringify(response.structuredContent, null, 2) : response.content[0]?.text,
);
process.exitCode = response.isError ? 1 : 0;
