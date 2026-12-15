import type { z } from "zod";

/** Reasoning effort values that the Codex models in use accept. `gpt-6.2-sol` and `gpt-6-luna` reject none and minimal. */
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export interface CapabilityDefaults {
  readonly model?: string;
  /** Model of a second attempt when the run on the default model returns no answer. Unused when the caller picks the model. */
  readonly fallbackModel?: string;
  readonly effort?: Effort;
  /** Recommended time budget that the agent receives in its instructions: one value or one per effort. */
  readonly timeoutSeconds?: number | Readonly<Partial<Record<Effort, number>>>;
}

/** A research scenario that codex-mcp publishes as its own MCP tool. The interface is described in docs/capabilities.md. */
export interface Capability<Input extends z.ZodObject = z.ZodObject, Prepared = unknown> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly input: Input;
  /** Schema of the optional `data` field. Every field must be required; use `.nullable()` for values that may be missing. */
  readonly data?: z.ZodType;
  readonly defaults?: CapabilityDefaults;
  /** Effort values the tool accepts, all of EFFORTS when absent. A restricted list needs `defaults.effort` from it. */
  readonly efforts?: readonly [Effort, ...Effort[]];
  /** Gives inner runs, including resumed conversations, the built-in Codex web search (`web_search = "live"`). */
  readonly webSearch?: boolean;
  // Method syntax keeps capabilities with different inputs assignable to the general Capability type.
  prepare?(input: z.output<Input>): Promise<Prepared>;
  prompt(input: z.output<Input>, prepared: Prepared, effort: Effort): string;
}

export function defineCapability<Input extends z.ZodObject, Prepared = undefined>(
  capability: Capability<Input, Prepared>,
): Capability<Input, Prepared> {
  return capability;
}
