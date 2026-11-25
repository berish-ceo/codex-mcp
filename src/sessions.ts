import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { EFFORTS } from "./capability.js";

const SESSIONS_FILE = "sessions.jsonl";
const DAY_MS = 24 * 60 * 60 * 1000;

const sessionRecord = z.object({
  session_id: z.string(),
  capability: z.string(),
  workdir: z.string().nullable(),
  model: z.string(),
  effort: z.enum(EFFORTS),
  created_at: z.iso.datetime(),
});
export type SessionRecord = z.infer<typeof sessionRecord>;

export async function recordSession(stateDir: string, record: SessionRecord): Promise<void> {
  await mkdir(stateDir, { recursive: true });
  await appendFile(join(stateDir, SESSIONS_FILE), `${JSON.stringify(record)}\n`);
}

/** The latest record of the session, or null when it is unknown or older than the retention period. */
export async function findSession(
  stateDir: string,
  sessionId: string,
  retentionDays: number,
  now = new Date(),
): Promise<SessionRecord | null> {
  const record = (await readRecords(stateDir)).findLast((candidate) => candidate.session_id === sessionId);
  return record && isFresh(record, retentionDays, now) ? record : null;
}

export async function pruneSessions(stateDir: string, retentionDays: number, now = new Date()): Promise<void> {
  const records = await readRecords(stateDir);
  const fresh = records.filter((record) => isFresh(record, retentionDays, now));
  if (fresh.length === records.length) return;
  // The rename keeps readers from seeing a half-written file. A record that another instance appends between the read
  // and the rename is lost, and continuing that session reports it as unknown.
  const file = join(stateDir, SESSIONS_FILE);
  const draft = `${file}.${process.pid}`;
  await writeFile(draft, fresh.map((record) => `${JSON.stringify(record)}\n`).join(""));
  await rename(draft, file);
}

async function readRecords(stateDir: string): Promise<SessionRecord[]> {
  let text: string;
  try {
    text = await readFile(join(stateDir, SESSIONS_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return text.split("\n").flatMap((line) => {
    if (line.trim() === "") return [];
    try {
      const parsed = sessionRecord.safeParse(JSON.parse(line));
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
}

function isFresh(record: SessionRecord, retentionDays: number, now: Date): boolean {
  return now.getTime() - Date.parse(record.created_at) < retentionDays * DAY_MS;
}
