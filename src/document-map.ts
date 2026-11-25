// Port of build_document_map from antigravity-mcp: the current Markdown documents of a project grouped by folder.
import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const VERSION_FOLDER = /^\d+\.\d+\.\d+$/;

/** Map lines look like `folder/: file, file`; the model picks candidates from it by name. */
export async function buildDocumentMap(root: string): Promise<string> {
  const currentVersions = new Map<string, string | null>();
  const currentVersion = async (setDir: string): Promise<string | null> => {
    if (!currentVersions.has(setDir)) currentVersions.set(setDir, await readCurrentVersion(root, setDir));
    return currentVersions.get(setDir) ?? null;
  };

  const groups = new Map<string, string[]>();
  for (const path of (await listMarkdownFiles(root)).sort()) {
    const parts = path.split("/");
    // Installed agent skills and dependencies are not project documents. git already drops ignored folders, and the
    // fallback walk skips every hidden folder.
    if (parts.some((part) => part === ".agents" || part === "node_modules")) continue;
    if (!(await isKind(join(root, path), "file"))) continue;
    const index = parts.slice(0, -1).findIndex((part) => VERSION_FOLDER.test(part));
    if (index !== -1) {
      if (parts[index] !== (await currentVersion(parts.slice(0, index).join("/")))) continue;
      const rest = parts.slice(index + 1);
      // A version folder with snapshots/ keeps the version's documents there; its other files are working records.
      const hasSnapshots = await isKind(join(root, ...parts.slice(0, index + 1), "snapshots"), "directory");
      if (hasSnapshots && rest[0] !== "snapshots" && rest.join("/") !== "changelog.md") continue;
    }
    const folder = dirname(path);
    const name = parts.at(-1) ?? path;
    groups.set(folder, [...(groups.get(folder) ?? []), name]);
  }
  return [...groups].map(([folder, names]) => `${folder}/: ${names.join(", ")}`).join("\n");
}

/** The manifest names the implemented version; without it the newest version folder is current. */
async function readCurrentVersion(root: string, setDir: string): Promise<string | null> {
  const versions = (await readdir(join(root, setDir)))
    .filter((name) => VERSION_FOLDER.test(name))
    .sort((left, right) => compareVersions(left, right));
  let declared: unknown = null;
  try {
    declared = JSON.parse(await readFile(join(root, dirname(setDir), "package.json"), "utf8")).version;
  } catch {
    declared = null;
  }
  if (typeof declared === "string" && versions.includes(declared)) return declared;
  return versions.at(-1) ?? null;
}

function compareVersions(left: string, right: string): number {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);
  for (let index = 0; index < 3; index++) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Markdown files under root relative to it, honouring .gitignore inside a git work tree. */
async function listMarkdownFiles(root: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*.md"],
      { timeout: 10_000, maxBuffer: 64 * 1024 * 1024 },
    );
    return stdout.split("\0").filter((path) => path !== "");
  } catch {
    return walkMarkdownFiles(root, "");
  }
}

async function walkMarkdownFiles(root: string, relative: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(join(root, relative), { withFileTypes: true })) {
    const path = relative === "" ? entry.name : `${relative}/${entry.name}`;
    if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") {
      files.push(...(await walkMarkdownFiles(root, path)));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(path);
    }
  }
  return files;
}

async function isKind(path: string, kind: "file" | "directory"): Promise<boolean> {
  const info = await stat(path).catch(() => null);
  return kind === "file" ? Boolean(info?.isFile()) : Boolean(info?.isDirectory());
}
