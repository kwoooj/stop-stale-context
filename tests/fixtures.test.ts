// V1: 찌꺼기를 일부러 넣은 예시 레포(dirty)와 깨끗한 예시 레포(clean).
// 첫 판 규칙이 넣은 것을 모두 잡고(그 밖은 잡지 않고), 깨끗한 쪽은 알림 0, 경고 처리가 계획대로 동작하는지 본다.
import { describe, expect, it } from "vitest";
import { baseline, check } from "../src/check.js";
import type { Finding } from "../src/rules/types.js";
import { tempRepo } from "./helpers.js";

function fixture(name: "dirty" | "clean") {
  const repo = tempRepo(name);
  repo.commit("init");
  repo.git(["tag", "v1"]);
  return repo;
}
const keys = (fs: Finding[]) => fs.map((f) => f.key).sort();

/** 일부러 넣은 찌꺼기(규칙|파일|종류) */
const PLANTED = [
  "dead-option|app/settings.py|debug_sql|never",
  "dead-option|app/settings.py|use_cache|test-only",
  "dead-option|config/app.json|retryLimit|config",
  "dead-option|config/settings.yaml|max_rows|config",
  "dead-option|src/options.ts|ENABLE_RERANK|const-off",
  "dead-option|src/options.ts|cacheResults|never",
  "dead-option|src/options.ts|strictMode|test-only",
  "finished-doc|docs/meeting.md|record",
  "finished-doc|docs/plans/old-plan.md|plan",
  "header|docs/bad-role.md|role",
  "header|docs/no-header.md|missing",
  "header|docs/unknown-topic.md|topic",
  "ignore-reason|docs/ignores.md|reason|one-main|",
  "ignore-reason|docs/ignores.md|rule|nope|없는 규칙",
  "ignore-reason|docs/ignores.md|unused|header|예전 예외",
  "one-main|docs/operations/ci-notes.md|operations/ci",
  "one-main|topics.yml|missing:search/ranking",
  "stale-result|docs/records/old-result.md|no-base",
];

/** 검색 제한 시간을 10초에서 30초로 바꾸는 변경. 코드와 검색 문서만 고치고 README는 그대로 둔다 */
function changeTimeout(repo: ReturnType<typeof tempRepo>, file: string) {
  repo.write(
    file,
    repo.read(file).replace("SEARCH_TIMEOUT_SECONDS = 10", "SEARCH_TIMEOUT_SECONDS = 30"),
  );
  repo.write("docs/search.md", repo.read("docs/search.md").replace("10초", "30초"));
}

describe("V1 찌꺼기 레포", () => {
  it("레포 전체: 넣은 찌꺼기를 모두 잡고 그 밖은 없다", () => {
    const r = check(fixture("dirty").git, { kind: "repo" });
    expect(keys(r.open)).toEqual(PLANTED);
    expect(r.blocked).toBe(true);
    const rules = new Set(r.open.map((f) => f.rule));
    for (const rule of [
      "header",
      "finished-doc",
      "one-main",
      "stale-result",
      "ignore-reason",
      "dead-option",
    ]) {
      expect(rules.has(rule as Finding["rule"]), rule).toBe(true);
    }
  });

  it("값을 바꾼 변경: 남은 옛 값과 다시 볼 결과를 잡는다", () => {
    const repo = fixture("dirty");
    changeTimeout(repo, "src/search.ts");
    const r = check(repo.git, { kind: "repo" });
    const fresh = keys(r.open).filter((k) => !PLANTED.includes(k));
    expect(fresh).toEqual([
      "leftover-value|README.md|10초|3",
      "stale-result|docs/records/bench.md|changed",
    ]);
  });

  it("커밋 훅: 이 커밋이 만든 문제만 막고, 다른 파일의 옛 찌꺼기로는 막지 않는다", () => {
    const repo = fixture("dirty");
    changeTimeout(repo, "src/search.ts");
    repo.git(["add", "src/search.ts", "docs/search.md"]);
    const r = check(repo.git, { kind: "staged" });
    expect(r.blocked).toBe(true);
    expect(keys(r.open)).toEqual([
      "leftover-value|README.md|10초|3",
      "stale-result|docs/records/bench.md|changed",
    ]);
  });

  it("기준선: 옛 찌꺼기는 막지 않고 이 변경이 만든 것만 막는다", () => {
    const repo = fixture("dirty");
    baseline(repo.git);
    repo.commit("baseline");
    let r = check(repo.git, { kind: "repo" });
    expect(r.open).toEqual([]);
    expect(r.baselined).toHaveLength(PLANTED.length);
    repo.git(["checkout", "-qb", "feature"]);
    changeTimeout(repo, "src/search.ts");
    repo.commit("timeout 30");
    r = check(repo.git, { kind: "base", base: "main" });
    expect(keys(r.open)).toEqual([
      "leftover-value|README.md|10초|3",
      "stale-result|docs/records/bench.md|changed",
    ]);
    // 경고를 고치거나 이유를 적으면 머지할 수 있다
    repo.write("README.md", repo.read("README.md").replace("10초", "30초"));
    repo.write(
      "docs/records/bench.md",
      repo
        .read("docs/records/bench.md")
        .replace(
          "base: v1",
          "# stale-ignore stale-result: 제한 시간만 바뀌어 속도 결과는 그대로다\nbase: v1",
        ),
    );
    repo.commit("fix");
    r = check(repo.git, { kind: "base", base: "main" });
    expect(r.open).toEqual([]);
    expect(r.handled.map((f) => f.key)).toEqual(["stale-result|docs/records/bench.md|changed"]);
    expect(r.blocked).toBe(false);
  });
});

describe("V1 깨끗한 레포", () => {
  it("레포 전체: 알림 0(예외로 끝낸 것만 있다)", () => {
    const r = check(fixture("clean").git, { kind: "repo" });
    expect(r.open).toEqual([]);
    expect(keys(r.handled)).toEqual(["one-main|docs/search-faq.md|search/overview"]);
  });

  it("값을 바꾸며 같은 값을 적은 곳을 함께 고치면 알림 0", () => {
    const repo = fixture("clean");
    changeTimeout(repo, "src/config.ts");
    repo.write("README.md", repo.read("README.md").replace("10초", "30초"));
    repo.git(["add", "-A"]);
    expect(check(repo.git, { kind: "staged" }).open).toEqual([]);
    expect(check(repo.git, { kind: "repo" }).open).toEqual([]);
  });

  it("같은 변경에서 README를 빠뜨리면 잡는다", () => {
    const repo = fixture("clean");
    changeTimeout(repo, "src/config.ts");
    repo.git(["add", "-A"]);
    expect(keys(check(repo.git, { kind: "staged" }).open)).toEqual([
      "leftover-value|README.md|10초|3",
    ]);
  });
});
