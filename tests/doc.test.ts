import { describe, expect, it } from "vitest";
import { parseConfig, severityOf } from "../src/config.js";
import { readHeader, readTopics } from "../src/doc.js";
import { matchGlob } from "../src/glob.js";

describe("머리말", () => {
  it("키와 줄 번호를 읽는다", () => {
    const h = readHeader(
      "---\nrole: plan\ntopic: operations/ci\nstatus: done\ncovers: [src/a.ts]\n---\n# 제목\n",
    );
    expect(h.present).toBe(true);
    expect(h.data).toEqual({
      role: "plan",
      topic: "operations/ci",
      status: "done",
      covers: ["src/a.ts"],
    });
    expect(h.lines.status).toBe(4);
    expect(h.end).toBe(6);
  });

  it("머리말이 없거나 닫히지 않거나 YAML이 틀리면 알린다", () => {
    expect(readHeader("# 제목\n").present).toBe(false);
    expect(readHeader("---\nrole: plan\n").error).toBe("unclosed");
    expect(readHeader("---\nrole: [plan\n---\n").error).toBeDefined();
  });
});

describe("topics.yml", () => {
  it("분류/주제와 메인 문서, 줄 번호", () => {
    const t = readTopics(
      "topics.yml",
      "# 주제 목록\noperations:\n  ci: docs/ci.md\n  deploy: { main: docs/deploy.md }\nproduct:\n  search:\n",
    );
    expect(t.error).toBeUndefined();
    expect([...t.topics.values()]).toEqual([
      { id: "operations/ci", main: "docs/ci.md", line: 3 },
      { id: "operations/deploy", main: "docs/deploy.md", line: 4 },
      { id: "product/search", main: null, line: 6 },
    ]);
  });

  it("두 단계가 아니면 잘못이다", () => {
    expect(readTopics("topics.yml", "operations: docs/ci.md\n").error?.line).toBe(1);
  });
});

describe("설정", () => {
  it("기본값과 덮어쓰기", () => {
    const c = parseConfig(
      "lang: en\nignore: [tests/fixtures/]\nrules:\n  one-main: off\n  nope: fail\n",
    );
    expect(c.lang).toBe("en");
    expect(c.ignore).toContain("tests/fixtures/");
    expect(c.ignore).toContain("node_modules/");
    expect(severityOf(c, "one-main")).toBe("off");
    expect(severityOf(c, "header")).toBe("fail");
  });
});

describe("경로 패턴", () => {
  it.each([
    ["docs/records/a.md", "docs/records/", true],
    ["docs/recordsx/a.md", "docs/records/", false],
    ["a/b/README.md", "README.md", true],
    ["config/app/x.yml", "config/**/*.yml", true],
    ["config/x.yml", "config/**/*.yml", true],
    ["src/x.yml", "config/**/*.yml", false],
    ["tests/a.test.ts", "*.test.ts", true],
  ])("%s ~ %s → %s", (file, pattern, want) => {
    expect(matchGlob(file, pattern)).toBe(want);
  });
});
