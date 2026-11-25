import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const POLL_MS = 500;

/**
 * Wait for one of `limit` slots shared by every codex-mcp process of the user and return the function that frees it.
 * Rejects when `signal` aborts while waiting.
 */
export async function acquireSlot(
  dir: string,
  limit: number,
  signal: AbortSignal,
  pollMs = POLL_MS,
): Promise<() => Promise<void>> {
  await mkdir(dir, { recursive: true });
  for (;;) {
    signal.throwIfAborted();
    for (let index = 0; index < limit; index++) {
      const path = join(dir, `slot-${index}.lock`);
      if (await tryLock(path)) {
        return () => unlink(path).catch(() => {});
      }
    }
    await sleep(pollMs, undefined, { signal });
  }
}

// Node has no flock, so a slot is a file holding the PID of its owner. A slot whose owner is gone is taken over.
// Two processes that take over the same abandoned slot at once can briefly exceed the limit by one run.
async function tryLock(path: string): Promise<boolean> {
  if (await createLock(path)) return true;
  if (await ownerAlive(path)) return false;
  await unlink(path).catch(() => {});
  return createLock(path);
}

async function createLock(path: string): Promise<boolean> {
  // link() fails when the slot exists, so the slot never appears without the PID inside.
  const draft = `${path}.${randomUUID()}`;
  await writeFile(draft, String(process.pid));
  try {
    await link(draft, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    await unlink(draft);
  }
}

async function ownerAlive(path: string): Promise<boolean> {
  const pid = Number(await readFile(path, "utf8").catch(() => ""));
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
