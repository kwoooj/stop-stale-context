import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";
import { makeContext, runRules } from "../src/engine.js";
import { memorySnapshot } from "../src/snapshot.js";

const TOPICS = "operations:\n  ci: docs/ci.md\nproduct:\n  search: docs/search.md\n  billing:\n";
const head = (...lines: string[]) => `---\n${lines.join("\n")}\n---\n# 제목\n`;

function run(
  files: Record<string, string>,
  { config = "", changed = {} }: { config?: string; changed?: Record<string, string[]> } = {},
) {
  const snap = memorySnapshot({ "topics.yml": TOPICS, ...files }, changed);
  return runRules(makeContext(snap, parseConfig(config)));
}
const keys = (fs: { key: string }[]) => fs.map((f) => f.key).sort();

describe("header", () => {
  it("머리말이 없거나 값이 틀리면 실패", () => {
    const found = run({
      "docs/ci.md": head("role: current", "topic: operations/ci"),
      "docs/search.md": head("role: current", "topic: product/search"),
      "docs/none.md": "# 머리말 없음\n",
      "docs/draft.md": head("role: draft", "topic: operations/ci"),
      "docs/notopic.md": head("role: view"),
      "docs/unknown.md": head("role: view", "topic: product/nope"),
      "docs/flat.md": head("role: view", "topic: search"),
      "docs/plan.md": head("role: plan", "topic: product/search"),
      "docs/status.md": head("role: view", "topic: product/search", "status: done"),
      "docs/broken.md": "---\nrole: [x\n---\n",
      "README.md": "# 진입점은 머리말을 요구하지 않는다\n",
    });
    expect(found.every((f) => f.rule === "header" && f.severity === "fail")).toBe(true);
    expect(keys(found)).toEqual([
      "header|docs/broken.md|yaml",
      "header|docs/draft.md|role",
      "header|docs/flat.md|topic",
      "header|docs/none.md|missing",
      "header|docs/notopic.md|topic",
      "header|docs/plan.md|status",
      "header|docs/status.md|status",
      "header|docs/unknown.md|topic",
    ]);
    expect(found.find((f) => f.file === "docs/draft.md")?.line).toBe(2);
  });

  it("README와 번역본(README.ko.md)은 머리말을 요구하지 않는다", () => {
    const found = run({
      "README.md": "# 앱\n",
      "README.ko.md": "# 앱\n",
      "docs/README.zh-CN.md": "# 앱\n",
    });
    expect(keys(found.filter((f) => f.rule === "header"))).toEqual([]);
  });

  it("기록 폴더 안은 머리말이 없어도 되고, 있으면 적힌 값만 검사한다", () => {
    const found = run(
      {
        "docs/ci.md": head("role: current", "topic: operations/ci"),
        "docs/search.md": head("role: current", "topic: product/search"),
        "docs/log/2026-11-01.md": "# 그날 한 일\n",
        "docs/review/day04.md": "# 회고\n",
        "docs/log/measured.md": head("base: abc123"),
        "docs/log/typo.md": head("role: draft"),
        "docs/log/current.md": head("role: current", "topic: operations/ci"),
        "docs/outside.md": "# 기록 폴더 밖\n",
      },
      { config: "records: [docs/log/, docs/review/]\n" },
    );
    expect(keys(found)).toEqual([
      "header|docs/log/typo.md|role",
      "header|docs/outside.md|missing",
      // 머리말이 있으면 base도 그대로 읽는다(이 메모리 레포에는 그 커밋이 없다)
      "stale-result|docs/log/measured.md|bad-base",
    ]);
  });

  it("topics.yml이 틀리면 그 줄에서 알린다", () => {
    const snap = memorySnapshot({ "topics.yml": "ops: docs/ci.md\n" });
    const found = runRules(makeContext(snap, parseConfig("")));
    expect(keys(found)).toEqual(["header|topics.yml|topics-yaml"]);
  });
});

describe("finished-doc", () => {
  it("끝난 계획과 기록 문서가 기록 폴더 밖이면 실패, 안이면 통과", () => {
    const found = run({
      "docs/ci.md": head("role: current", "topic: operations/ci"),
      "docs/search.md": head("role: current", "topic: product/search"),
      "docs/plans/a.md": head("role: plan", "topic: product/search", "status: done"),
      "docs/plans/b.md": head("role: plan", "topic: product/search", "status: active"),
      "docs/plans/c.md": head("role: plan", "topic: product/search", "status: dropped"),
      "docs/meeting.md": head("role: record", "topic: product/search", "base: abc"),
      "docs/records/d.md": head("role: plan", "topic: product/search", "status: done"),
    }).filter((f) => f.rule === "finished-doc");
    expect(keys(found)).toEqual([
      "finished-doc|docs/meeting.md|record",
      "finished-doc|docs/plans/a.md|plan",
      "finished-doc|docs/plans/c.md|plan",
    ]);
    expect(found.find((f) => f.file === "docs/plans/a.md")?.line).toBe(4);
  });
});

describe("one-main", () => {
  it("메인이 있는 주제에 현행 문서를 하나 더 두면 경고", () => {
    const found = run({
      "docs/ci.md": head("role: current", "topic: operations/ci"),
      "docs/ci-notes.md": head("role: current", "topic: operations/ci"),
      "docs/ci-plan.md": head("role: plan", "topic: operations/ci", "status: active"),
      "docs/search.md": head("role: current", "topic: product/search"),
      "docs/billing-a.md": head("role: current", "topic: product/billing"),
      "docs/billing-b.md": head("role: current", "topic: product/billing"),
    }).filter((f) => f.rule === "one-main");
    expect(found.every((f) => f.severity === "warn")).toBe(true);
    expect(keys(found)).toEqual([
      "one-main|docs/billing-a.md|product/billing",
      "one-main|docs/billing-b.md|product/billing",
      "one-main|docs/ci-notes.md|operations/ci",
    ]);
  });

  it("메인 문서가 없거나 머리말이 다른 주제면 경고", () => {
    const found = run({
      "docs/ci.md": head("role: current", "topic: product/search"),
    }).filter((f) => f.rule === "one-main");
    expect(keys(found)).toEqual([
      "one-main|docs/ci.md|main-header",
      "one-main|topics.yml|missing:product/search",
    ]);
  });

  it("README처럼 머리말 없는 진입점도 메인이 될 수 있다", () => {
    const snap = memorySnapshot({
      "topics.yml": "getting-started:\n  setup: README.md\n",
      "README.md": "# 시작\n",
      "docs/setup.md": head("role: current", "topic: getting-started/setup"),
    });
    const found = runRules(makeContext(snap, parseConfig("")));
    expect(keys(found)).toEqual(["one-main|docs/setup.md|getting-started/setup"]);
  });
});

describe("stale-result", () => {
  const ok = {
    "docs/ci.md": head("role: current", "topic: operations/ci"),
    "docs/search.md": head("role: current", "topic: product/search"),
  };
  it("기준 커밋이 없거나, 모르는 커밋이거나, 다룬 코드가 그 뒤 바뀌면 경고", () => {
    const found = run(
      {
        ...ok,
        "src/search.ts": "x",
        "src/rank.ts": "y",
        "docs/records/no-base.md": head("role: record", "topic: product/search"),
        "docs/records/unknown.md": head(
          "role: record",
          "topic: product/search",
          "base: nope",
          "covers: [src/search.ts]",
        ),
        "docs/records/changed.md": head(
          "role: record",
          "topic: product/search",
          "base: b1",
          "covers: [src/search.ts, src/gone.ts]",
        ),
        "docs/records/fine.md": head(
          "role: record",
          "topic: product/search",
          "base: b1",
          "covers: [src/rank.ts]",
        ),
      },
      { changed: { b1: ["src/search.ts"] } },
    ).filter((f) => f.rule === "stale-result");
    expect(keys(found)).toEqual([
      "stale-result|docs/records/changed.md|changed",
      "stale-result|docs/records/changed.md|covers-missing:src/gone.ts",
      "stale-result|docs/records/no-base.md|no-base",
      "stale-result|docs/records/unknown.md|bad-base",
    ]);
    expect(found.find((f) => f.key.endsWith("changed"))?.related).toEqual(["src/search.ts"]);
  });
});

describe("언어와 세기 설정", () => {
  it("영어 메시지, 끈 규칙, 바꾼 세기", () => {
    const found = run(
      { "docs/none.md": "# x\n", "docs/ci.md": head("role: record", "topic: operations/ci") },
      { config: "lang: en\nrules:\n  stale-result: off\n  finished-doc: warn\n" },
    );
    expect(found.find((f) => f.rule === "header")?.what).toBe("no header (role, topic)");
    expect(found.some((f) => f.rule === "stale-result")).toBe(false);
    expect(found.find((f) => f.rule === "finished-doc")?.severity).toBe("warn");
  });
});
