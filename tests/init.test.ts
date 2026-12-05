// V5: 빈 TS·Python 예시 프로젝트에 init → 커밋 훅이 2초 안에 돌고, CI 파일이 문법 검사를 통과한다
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parse, parseDocument } from "yaml";
import { check } from "../src/check.js";
import { HOOK_MARK, init } from "../src/init.js";
import { tempRepo } from "./helpers.js";

const BIN = path.resolve(import.meta.dirname, "../dist/src/bin.js");
const HOOK = `"${process.execPath.replaceAll("\\", "/")}" "${BIN.replaceAll("\\", "/")}"`;

function quietInit(repo: ReturnType<typeof tempRepo>, opts: Parameters<typeof init>[1] = {}) {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    expect(init(repo.git, { hookCommand: HOOK, ...opts })).toBe(0);
    return log.mock.calls.map((c) => String(c[0])).join("\n");
  } finally {
    log.mockRestore();
  }
}

/** 훅을 켠 채로 커밋한다. 걸린 시간과 성공 여부 */
function commitWithHook(repo: ReturnType<typeof tempRepo>, message: string) {
  repo.git(["add", "-A"]);
  const start = Date.now();
  const r = spawnSync("git", ["-C", repo.dir, "commit", "-qm", message], { encoding: "utf8" });
  return { ok: r.status === 0, ms: Date.now() - start, out: `${r.stdout}${r.stderr}` };
}

/**
 * 깔린 훅 파일을 git처럼 sh로 돌린 시간(ms). 다른 테스트 파일이 함께 돌며 생기는 흔들림을 덜려고
 * 세 번 중 가장 빠른 값을 쓴다
 */
function hookMs(repo: ReturnType<typeof tempRepo>): number {
  const times = [0, 1, 2].map(() => {
    const start = Date.now();
    spawnSync("sh", [".git/hooks/pre-commit"], { cwd: repo.dir, encoding: "utf8" });
    return Date.now() - start;
  });
  return Math.min(...times);
}

function tsProject() {
  const repo = tempRepo();
  repo.write("package.json", '{ "name": "demo", "private": true }\n');
  repo.write("tsconfig.json", '{ "compilerOptions": { "strict": true } }\n');
  repo.write("src/index.ts", "export const hello = () => 'hi';\n");
  repo.write("README.md", "# demo\n");
  repo.commit("init");
  return repo;
}

function pyProject() {
  const repo = tempRepo();
  repo.write("pyproject.toml", '[project]\nname = "demo"\n');
  repo.write("app/__init__.py", "");
  repo.write("app/main.py", "def main():\n    return 1\n");
  repo.commit("init");
  return repo;
}

describe("stale init (V5)", () => {
  it("빌드된 실행 파일이 있다(pnpm build)", () => {
    expect(existsSync(BIN), "pnpm build를 먼저 돌린다").toBe(true);
  });

  it.each([
    ["TS", tsProject],
    ["Python", pyProject],
  ])("%s: 깐 뒤 커밋 훅이 2초 안에 돌고, 문제 있는 커밋은 막는다", (_name, make) => {
    const repo = make();
    const out = quietInit(repo);
    expect(out).toContain("stale check");
    expect(out).toContain("AGENTS.md");
    for (const f of [
      ".stale.yml",
      "topics.yml",
      ".github/workflows/stale.yml",
      ".git/hooks/pre-commit",
    ]) {
      expect(existsSync(path.join(repo.dir, f)), f).toBe(true);
    }
    // 깔린 직후 레포는 깨끗하다
    expect(check(repo.git, { kind: "repo" }).open).toEqual([]);

    const ok = commitWithHook(repo, "stale init");
    expect(ok.ok, ok.out).toBe(true);

    repo.write("docs/notes.md", "# 머리말 없는 문서\n");
    const blocked = commitWithHook(repo, "notes");
    expect(blocked.ok).toBe(false);
    expect(blocked.out).toContain("docs/notes.md:1");
    // 막는 경우(파일을 스테이징한 채)의 훅 시간
    expect(hookMs(repo)).toBeLessThan(2000);
  });

  it("CI 파일이 문법 검사를 통과한다(GitHub Actions·GitLab CI)", () => {
    const repo = pyProject();
    repo.write("src/web/index.ts", "export {};\n");
    quietInit(repo, { ci: "both" });
    for (const f of [".github/workflows/stale.yml", ".gitlab/stale.gitlab-ci.yml"]) {
      const doc = parseDocument(readFileSync(path.join(repo.dir, f), "utf8"), {
        prettyErrors: false,
      });
      expect(doc.errors, f).toEqual([]);
      expect(doc.warnings, f).toEqual([]);
    }
    const gh = parse(readFileSync(path.join(repo.dir, ".github/workflows/stale.yml"), "utf8"));
    expect(Object.keys(gh.on)).toEqual(["pull_request", "push"]);
    const steps = gh.jobs.stale.steps as { uses?: string; run?: string; if?: string }[];
    expect(steps[0]?.uses).toMatch(/^actions\/checkout@[0-9a-f]{40}$/);
    expect(steps.find((s) => s.if?.includes("pull_request"))?.run).toContain("check --base");
    expect(gh.jobs["existing-tools"].steps.map((s: { run?: string }) => s.run)).toEqual(
      expect.arrayContaining(["npx --yes knip", "pipx run ruff check --select ERA001 ."]),
    );
    for (const job of Object.values(gh.jobs) as { "runs-on": string; steps: unknown[] }[]) {
      expect(job["runs-on"]).toBe("ubuntu-latest");
      expect(Array.isArray(job.steps)).toBe(true);
    }
    const gl = parse(readFileSync(path.join(repo.dir, ".gitlab/stale.gitlab-ci.yml"), "utf8"));
    expect(gl.stale.script.at(-1)).toContain("check --base FETCH_HEAD");
    for (const job of Object.values(gl) as { script: unknown; image: string }[]) {
      expect(Array.isArray(job.script)).toBe(true);
      expect(typeof job.image).toBe("string");
    }
    // GitLab 원격이 아니면 팀의 .gitlab-ci.yml은 만들지 않는다
    expect(existsSync(path.join(repo.dir, ".gitlab-ci.yml"))).toBe(false);
  });

  it("--trial은 아무것도 막지 않는다", () => {
    const repo = tsProject();
    quietInit(repo, { trial: true });
    expect(commitWithHook(repo, "init").ok).toBe(true);
    repo.write("docs/notes.md", "# 머리말 없음\n");
    const r = commitWithHook(repo, "notes");
    expect(r.ok, r.out).toBe(true);
    expect(r.out).toContain("시험 모드");
  });

  it("있는 파일과 남의 훅은 덮어쓰지 않는다", () => {
    const repo = tsProject();
    repo.write("topics.yml", "mine:\n  x:\n");
    repo.write(".git/hooks/pre-commit", "#!/bin/sh\necho team hook\n");
    const out = quietInit(repo);
    expect(repo.read("topics.yml")).toBe("mine:\n  x:\n");
    expect(repo.read(".git/hooks/pre-commit")).not.toContain(HOOK_MARK);
    expect(out).toContain("check --staged");
    const again = quietInit(repo);
    expect(again).toContain(".stale.yml");
    expect(again).not.toMatch(/^\s+\+ /m);
  });

  it("폴더 구조로 주제 목록 초안을 만든다", () => {
    const repo = tempRepo();
    repo.write("packages/web/README.md", "# web\n");
    repo.write("packages/web/src/a.ts", "export {};\n");
    repo.write("packages/api/src/b.ts", "export {};\n");
    repo.write("docs/log/2026-01-01.md", "x\n");
    repo.write("CLAUDE.md", "# 지시\n");
    repo.commit("init");
    quietInit(repo, { ci: "none" });
    const topics = parse(repo.read("topics.yml"));
    expect(Object.keys(topics)).toEqual([
      "architecture",
      "operations",
      "conventions",
      "getting-started",
      "api",
      "web",
    ]);
    expect(topics.web.overview).toBe("packages/web/README.md");
    const config = parse(repo.read(".stale.yml"));
    expect(config.records).toEqual(["docs/log/"]);
    expect(config.agentFiles).toEqual(["CLAUDE.md"]);
  });
});
