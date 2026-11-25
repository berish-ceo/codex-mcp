import { spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { acquireSlot } from "../src/queue.js";

const POLL_MS = 10;

async function slotsDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "codex-mcp-slots-"));
}

function track(promise: Promise<unknown>): { settled: boolean } {
  const state = { settled: false };
  promise.then(
    () => {
      state.settled = true;
    },
    () => {
      state.settled = true;
    },
  );
  return state;
}

describe("acquireSlot", () => {
  it("waits for a slot held by this process", async () => {
    const dir = await slotsDir();
    const signal = new AbortController().signal;
    const release = await acquireSlot(dir, 1, signal, POLL_MS);
    const waiting = acquireSlot(dir, 1, signal, POLL_MS);
    const state = track(waiting);
    await sleep(100);
    expect(state.settled).toBe(false);
    await release();
    await (await waiting)();
  });

  it("waits for a slot held by another live process and takes it over when that process exits", async () => {
    const dir = await slotsDir();
    const holder = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
    await writeFile(join(dir, "slot-0.lock"), String(holder.pid));
    const waiting = acquireSlot(dir, 1, new AbortController().signal, POLL_MS);
    const state = track(waiting);
    await sleep(100);
    expect(state.settled).toBe(false);
    const exited = new Promise((resolve) => holder.once("exit", resolve));
    holder.kill();
    await exited;
    await (await waiting)();
  });

  it("takes over a slot whose owner no longer exists", async () => {
    const dir = await slotsDir();
    await writeFile(join(dir, "slot-0.lock"), "999999");
    const release = await acquireSlot(dir, 1, new AbortController().signal, POLL_MS);
    await release();
  });

  it("stops waiting when the signal aborts", async () => {
    const dir = await slotsDir();
    const release = await acquireSlot(dir, 1, new AbortController().signal, POLL_MS);
    const controller = new AbortController();
    const waiting = acquireSlot(dir, 1, controller.signal, POLL_MS);
    controller.abort();
    await expect(waiting).rejects.toThrow();
    await release();
  });
});
