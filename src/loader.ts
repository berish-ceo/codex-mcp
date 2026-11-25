import { readdir } from "node:fs/promises";
import { z } from "zod";
import type { Capability } from "./capability.js";

const RESERVED_NAMES = new Set(["codex_continue"]);

/** Load every capability module next to this file. Builds contain only .js; tests import the .ts sources. */
export async function loadCapabilities(
  directory: URL = new URL("./capabilities/", import.meta.url),
): Promise<Capability[]> {
  const files = (await readdir(directory)).filter((name) => /\.(js|ts)$/.test(name) && !name.endsWith(".d.ts")).sort();
  const capabilities: Capability[] = [];
  for (const file of files) {
    const module: { default?: unknown } = await import(new URL(file, directory).href);
    const capability = module.default;
    if (!isCapability(capability)) {
      throw new Error(`${file} must export the result of defineCapability(...) by default`);
    }
    if (RESERVED_NAMES.has(capability.name) || capabilities.some((loaded) => loaded.name === capability.name)) {
      throw new Error(`${file} declares the tool name ${capability.name}, which is already taken`);
    }
    capabilities.push(capability);
  }
  return capabilities;
}

function isCapability(value: unknown): value is Capability {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<Record<keyof Capability, unknown>>;
  return (
    typeof candidate.name === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.description === "string" &&
    candidate.input instanceof z.ZodObject &&
    typeof candidate.prompt === "function"
  );
}
