import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import docsResearch from "../src/capabilities/docs-research.js";
import { buildDocumentMap } from "../src/document-map.js";

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "codex-mcp-docs-"));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

describe("buildDocumentMap", () => {
  it("lists current documents only", async () => {
    const root = await project({
      "README.md": "",
      "docs/guide.md": "",
      "pkg/package.json": '{"version": "1.0.0"}',
      "pkg/docs/1.0.0/snapshots/spec.md": "",
      "pkg/docs/1.0.0/changelog.md": "",
      "pkg/docs/1.0.0/plan.md": "",
      "pkg/docs/2.0.0/snapshots/spec.md": "",
      "lib/docs/0.1.0/notes.md": "",
      "lib/docs/0.2.0/notes.md": "",
      "notes/sessions/log.md": "",
      "node_modules/dep/README.md": "",
      ".hidden/secret.md": "",
    });
    expect((await buildDocumentMap(root)).split("\n")).toEqual([
      "./: README.md",
      "docs/: guide.md",
      "lib/docs/0.2.0/: notes.md",
      "notes/sessions/: log.md",
      "pkg/docs/1.0.0/: changelog.md",
      "pkg/docs/1.0.0/snapshots/: spec.md",
    ]);
  });

  it("keeps project folders with a dot inside a git work tree", async () => {
    const root = await project({
      "README.md": "",
      ".agent-style/RULES.md": "",
      ".codex/skills/house/SKILL.md": "",
      ".agents/skills/vendor/SKILL.md": "",
    });
    execFileSync("git", ["init", "-q", root]);
    expect((await buildDocumentMap(root)).split("\n")).toEqual([
      ".agent-style/: RULES.md",
      ".codex/skills/house/: SKILL.md",
      "./: README.md",
    ]);
  });
});

describe("docs_research prompt", () => {
  it("starts from the document map and puts it at the end", () => {
    const map = "./: README.md";
    const prompt = docsResearch.prompt({ query: "q", workdir: "/project", scope: "current" }, map, "low");
    expect(prompt).toContain("1. Начни с карты документов");
    expect(prompt).toContain("7. Остановись");
    expect(prompt).toContain("не длиннее 400 слов");
    expect(prompt.endsWith(map)).toBe(true);
    const deep = docsResearch.prompt({ query: "q", workdir: "/project", scope: "current" }, "", "high");
    expect(deep).not.toContain("Карта документов");
    expect(deep).not.toContain("не длиннее");
  });
});
