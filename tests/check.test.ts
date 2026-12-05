import { describe, expect, it } from "vitest";
import { baseline, check, todo } from "../src/check.js";
import { parseConfig } from "../src/config.js";
import { makeContext, runRules } from "../src/engine.js";
import { formatText } from "../src/format.js";
import { parseDirectives } from "../src/ignore.js";
import { memorySnapshot } from "../src/snapshot.js";
import { tempRepo } from "./helpers.js";

const head = (...lines: string[]) => `---\n${lines.join("\n")}\n---\n# 제목\n`;
const TOPICS = "product:\n  search: docs/search.md\n  billing:\n";
const keys = (fs: { key: string }[]) => fs.map((f) => f.key).sort();

describe("ignore-reason", () => {
  const run = (files: Record<string, string>) =>
    runRules(makeContext(memorySnapshot({ "topics.yml": TOPICS, ...files }), parseConfig("")));
  const search = head("role: current", "topic: product/search");

  it("이유 있는 예외는 문제를 끝내고, 이유 없음·없는 규칙·쓸모없는 예외는 실패", () => {
    const found = run({
      "docs/search.md": search,
      "docs/a.md": `---\nrole: current\n# stale-ignore one-main: 검색 FAQ는 따로 둔다\ntopic: product/search\n---\n`,
      "docs/b.md": `<!-- stale-ignore one-main -->\n${search}`,
      "docs/c.md": `${search}\n<!-- stale-ignore nope: 이유 -->\n`,
      "docs/d.md": `${search}\n<!-- stale-ignore header: 예전 예외 -->\n`,
    });
    const handled = found.filter((f) => f.ignored);
    expect(keys(handled)).toEqual(["one-main|docs/a.md|product/search"]);
    expect(handled[0]?.ignored).toBe("검색 FAQ는 따로 둔다");
    const r6 = found.filter((f) => f.rule === "ignore-reason");
    expect(r6.every((f) => f.severity === "fail")).toBe(true);
    expect(keys(r6)).toEqual([
      "ignore-reason|docs/b.md|reason|one-main|",
      "ignore-reason|docs/c.md|rule|nope|이유",
      "ignore-reason|docs/d.md|unused|header|예전 예외",
    ]);
  });

  it("파일 전체 예외", () => {
    const found = run({
      "docs/search.md": search,
      "docs/e.md": `${search}\n<!-- stale-ignore-file one-main: 옮기는 중 -->\n`,
    });
    expect(found.filter((f) => !f.ignored)).toEqual([]);
  });

  it("코드 블록·인라인 코드·문자열 속 글자는 예외가 아니다", () => {
    expect(parseDirectives("a.md", "```\n<!-- stale-ignore header: x -->\n```\n")).toEqual([]);
    expect(parseDirectives("a.md", "쓰는 법: `stale-ignore header: x`\n")).toEqual([]);
    expect(parseDirectives("a.ts", 'const s = "// stale-ignore header: x";\n')).toEqual([]);
    expect(parseDirectives("a.ts", "x(); // stale-ignore header: x\n")).toHaveLength(1);
    expect(
      parseDirectives("a.py", "x = 1  # stale-ignore dead-option: 배포에서 켬\n"),
    ).toMatchObject([
      {
        file: "a.py",
        line: 1,
        wholeFile: false,
        rule: "dead-option",
        reason: "배포에서 켬",
      },
    ]);
  });
});

function docsRepo() {
  const repo = tempRepo();
  repo.write("topics.yml", TOPICS);
  repo.write("docs/search.md", head("role: current", "topic: product/search"));
  repo.write("docs/old.md", "# 머리말 없는 옛 문서\n");
  repo.commit("init");
  return repo;
}

describe("커밋 훅 범위(--staged)", () => {
  it("이 커밋이 고친 파일의 문제만 막고, 다른 파일의 옛 문제로는 막지 않는다", () => {
    const repo = docsRepo();
    repo.write("docs/new.md", head("role: view", "topic: product/search"));
    repo.git(["add", "docs/new.md"]);
    expect(check(repo.git, { kind: "staged" }).blocked).toBe(false);
    repo.write("docs/bad.md", "# 머리말 없음\n");
    repo.git(["add", "docs/bad.md"]);
    const r = check(repo.git, { kind: "staged" });
    expect(r.blocked).toBe(true);
    expect(r.open.map((f) => f.file)).toEqual(["docs/bad.md"]);
  });

  it("옛 문제가 있는 파일을 고치면 그 파일 문제는 막는다(기준선에 없으면)", () => {
    const repo = docsRepo();
    repo.write("docs/old.md", "# 머리말 없는 옛 문서\n고침\n");
    repo.git(["add", "docs/old.md"]);
    expect(check(repo.git, { kind: "staged" }).blocked).toBe(true);
  });
});

describe("PR 범위(--base)", () => {
  it("이 PR이 만든 경고를 그대로 두면 막고, 이유를 적거나 고치면 통과", () => {
    const repo = docsRepo();
    repo.git(["checkout", "-qb", "feature"]);
    repo.write("docs/search-faq.md", head("role: current", "topic: product/search"));
    repo.commit("faq");
    let r = check(repo.git, { kind: "base", base: "main" });
    expect(r.blocked).toBe(true);
    expect(keys(r.open)).toEqual(["one-main|docs/search-faq.md|product/search"]);
    expect(formatText(r).split("\n")[0]).toContain("이 PR이 만든 문제 1 · 끝냄 0 · 남음 1");

    repo.write(
      "docs/search-faq.md",
      `---\nrole: current\n# stale-ignore one-main: FAQ는 따로 둔다\ntopic: product/search\n---\n`,
    );
    r = check(repo.git, { kind: "base", base: "main" });
    expect(r.blocked).toBe(false);
    expect(r.handled).toHaveLength(1);
    expect(formatText(r).split("\n")[0]).toContain("끝냄 1 · 남음 0");

    repo.write("docs/search-faq.md", head("role: view", "topic: product/search"));
    r = check(repo.git, { kind: "base", base: "main" });
    expect(r.open).toEqual([]);
    expect(r.handled).toEqual([]);
  });

  it("PR끼리 겹쳐 생긴 경고는 최신 main 위에서 검사한 나중 PR에서 잡힌다", () => {
    const repo = docsRepo();
    const start = repo.git(["rev-parse", "HEAD"]).trim();
    repo.git(["checkout", "-qb", "a"]);
    repo.write("docs/billing.md", head("role: current", "topic: product/billing"));
    repo.commit("A");
    repo.git(["checkout", "-q", "main"]);
    repo.git(["merge", "-q", "--ff-only", "a"]);
    repo.git(["checkout", "-qb", "b", start]);
    repo.write("docs/billing-faq.md", head("role: current", "topic: product/billing"));
    repo.commit("B");
    // 옛 기준 위에서는 B 혼자라 문제가 없다
    expect(check(repo.git, { kind: "base", base: start }).open).toEqual([]);
    // CI처럼 최신 main에 합친 상태에서 보면 B가 만든 겹침이 나온다
    repo.git(["merge", "-q", "--no-edit", "main"]);
    const r = check(repo.git, { kind: "base", base: "main" });
    expect(r.blocked).toBe(true);
    expect(keys(r.open)).toEqual([
      "one-main|docs/billing-faq.md|product/billing",
      "one-main|docs/billing.md|product/billing",
    ]);
  });

  it("기준에 이미 있던 문제는 이 PR의 것이 아니다", () => {
    const repo = docsRepo();
    repo.git(["checkout", "-qb", "feature"]);
    repo.write("docs/search.md", `${head("role: current", "topic: product/search")}더함\n`);
    repo.commit("edit");
    expect(check(repo.git, { kind: "base", base: "main" }).open).toEqual([]);
  });
});

describe("기준선(stale baseline)", () => {
  it("옛 문제는 막지 않고, 고치면 기준 파일을 안 고쳐도 사라지며, --prune으로만 줄인다", () => {
    const repo = docsRepo();
    repo.write("docs/old2.md", "# 또 다른 옛 문서\n");
    repo.commit("old2");
    expect(check(repo.git, { kind: "repo" }).blocked).toBe(true);
    const b = baseline(repo.git);
    expect(b.kept).toBe(2);
    let r = check(repo.git, { kind: "repo" });
    expect(r.blocked).toBe(false);
    expect(r.baselined).toHaveLength(2);
    expect(formatText(r)).toContain("기준선의 옛 문제 2개");

    repo.write("docs/old2.md", head("role: view", "topic: product/search"));
    r = check(repo.git, { kind: "repo" });
    expect(r.baselined).toHaveLength(1);
    expect(todo(repo.git)).toHaveLength(1);
    expect(() => baseline(repo.git)).toThrow(/--prune/);
    expect(baseline(repo.git, { prune: true })).toMatchObject({ kept: 1, removed: 1 });

    repo.write("docs/new.md", "# 새 문서인데 머리말 없음\n");
    r = check(repo.git, { kind: "repo" });
    expect(r.blocked).toBe(true);
    expect(r.open.map((f) => f.file)).toEqual(["docs/new.md"]);
  });
});

describe("시험 모드와 상태 파일", () => {
  it("--trial은 아무것도 막지 않고, 검사는 레포에 파일을 만들지 않는다", () => {
    const repo = docsRepo();
    repo.write("docs/bad.md", "# x\n");
    repo.git(["add", "docs/bad.md"]);
    const r = check(repo.git, { kind: "staged" }, { trial: true });
    expect(r.open).toHaveLength(1);
    expect(r.blocked).toBe(false);
    expect(formatText(r)).toMatch(/^\[시험 모드: 막지 않음\]/);
    check(repo.git, { kind: "repo" });
    check(repo.git, { kind: "base", base: "main" });
    expect(repo.git(["status", "--porcelain", "--untracked-files=all"]).trim()).toBe(
      "A  docs/bad.md",
    );
  });
});
