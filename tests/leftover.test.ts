import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";
import { stagedChange, worktreeChange } from "../src/diff.js";
import { makeContext, runRules } from "../src/engine.js";
import {
  extractValues,
  hasLiteral,
  isRecordLine,
  literalChanges,
  nameWords,
} from "../src/rules/leftover.js";
import { openSnapshot } from "../src/snapshot.js";
import { tempRepo } from "./helpers.js";

function leftovers(repo: ReturnType<typeof tempRepo>, staged = false) {
  const snap = openSnapshot(repo.git, staged ? "index" : "worktree");
  const change = staged ? stagedChange(repo.git) : worktreeChange(repo.git);
  return runRules(makeContext(snap, parseConfig("rules:\n  header: off\n"), change))
    .filter((f) => f.rule === "leftover-value")
    .map((f) => `${f.file}:${f.line}`)
    .sort();
}

describe("leftover-value", () => {
  it("문서에서 바꾼 값이 다른 문서에 남으면 알린다(기록 문서·이력 줄은 빼고)", () => {
    const repo = tempRepo();
    repo.write("docs/search.md", "# 검색\n\n검색 타임아웃은 10초다.\n");
    repo.write(
      "README.md",
      "# 앱\n\n검색은 10초 안에 끝난다.\n\n## 변경 이력\n- 2026-01-01 검색 10초로 정함\n",
    );
    repo.write("docs/records/bench.md", "그때 검색은 10초였다.\n");
    repo.write("tests/search.test.ts", "// 10초\n");
    repo.commit("init");
    repo.write("docs/search.md", "# 검색\n\n검색 타임아웃은 30초다.\n");
    expect(leftovers(repo)).toEqual(["README.md:3"]);
  });

  it("코드에서 바꾼 `이름 = 값`의 옛 값이 문서·설정·주석에 남으면 알린다", () => {
    const repo = tempRepo();
    repo.write("src/config.ts", "// 검색 제한\nexport const SEARCH_TIMEOUT_SECONDS = 10;\n");
    repo.write(
      "docs/ops.md",
      "`SEARCH_TIMEOUT_SECONDS` 기본값은 10이다.\nsearch timeout: 10s\n결과는 10개까지 보여 준다.\n",
    );
    repo.write("deploy/app.yml", "search_timeout: 10\nworkers: 10\n");
    repo.commit("init");
    repo.write("src/config.ts", "// 검색 제한\nexport const SEARCH_TIMEOUT_SECONDS = 30;\n");
    expect(leftovers(repo)).toEqual(["deploy/app.yml:1", "docs/ops.md:1", "docs/ops.md:2"]);
  });

  it("지운 코드 이름이 문서에 남으면 알리고, 정의가 남아 있으면 넘어간다", () => {
    const repo = tempRepo();
    repo.write("src/a.ts", "export const OLD_FLAG = 1;\nexport const KEEP_FLAG = 2;\n");
    repo.write("src/b.ts", "import { KEEP_FLAG } from './a';\nuse(KEEP_FLAG);\n");
    repo.write("docs/flags.md", "OLD_FLAG를 켠다.\nKEEP_FLAG를 켠다.\n");
    repo.commit("init");
    repo.write("src/a.ts", "export const NEW_FLAG = 1;\nexport const KEEP_FLAG = 2;\n");
    repo.write("src/b.ts", "import { KEEP_FLAG } from './a';\nuse(1);\n");
    expect(leftovers(repo)).toEqual(["docs/flags.md:1"]);
  });

  it("문서가 가리키던 경로가 바뀌면 다른 문서의 옛 경로를 알리고, 파일이 그대로면 넘어간다", () => {
    const repo = tempRepo();
    repo.write("scripts/run.sh", "echo\n");
    repo.write("scripts/keep.sh", "echo\n");
    repo.write("docs/a.md", "실행: scripts/run.sh\n점검: scripts/keep.sh\n");
    repo.write("docs/b.md", "scripts/run.sh로 실행한다.\nscripts/keep.sh로 점검한다.\n");
    repo.commit("init");
    repo.remove("scripts/run.sh");
    repo.write("scripts/start.sh", "echo\n");
    repo.write("docs/a.md", "실행: scripts/start.sh\n점검: 손으로\n");
    expect(leftovers(repo)).toEqual(["docs/b.md:1"]);
  });

  it("커밋 훅에서는 스테이징한 변경만 본다", () => {
    const repo = tempRepo();
    repo.write("docs/a.md", "한도는 15개다.\n");
    repo.write("docs/b.md", "한도 15개를 넘지 않는다.\n");
    repo.commit("init");
    repo.write("docs/a.md", "한도는 17개다.\n");
    expect(leftovers(repo, true)).toEqual([]);
    repo.git(["add", "docs/a.md"]);
    expect(leftovers(repo, true)).toEqual(["docs/b.md:1"]);
  });
});

describe("작은 부품", () => {
  it("이름 = 값 바꾼 곳", () => {
    const diff = [
      {
        file: "app/settings.py",
        hunks: [
          {
            removed: [{ line: 3, text: "    max_rows: int = 100" }],
            added: [{ line: 3, text: "    max_rows: int = 500" }],
          },
        ],
      },
    ];
    expect(literalChanges(diff, [])).toEqual([
      { name: "max_rows", old: "100", now: "500", file: "app/settings.py" },
    ]);
  });

  it('JSX 속성 줄(className="…")은 값 정의로 보지 않는다. 같은 파일의 상수는 본다', () => {
    const diff = [
      {
        file: "web/Button.tsx",
        hunks: [
          {
            removed: [
              { line: 3, text: '        className="mt-4 w-full"' },
              { line: 9, text: "const MAX_ITEMS = 10;" },
            ],
            added: [
              { line: 3, text: '        className="mt-8 w-full"' },
              { line: 9, text: "const MAX_ITEMS = 20;" },
            ],
          },
        ],
      },
    ];
    expect(literalChanges(diff, [])).toEqual([
      { name: "MAX_ITEMS", old: "10", now: "20", file: "web/Button.tsx" },
    ]);
  });

  it("글자도 숫자도 없는 것(구분선)은 값으로 뽑지 않는다", () => {
    expect(extractValues("`----------------------------------------`", "a.md")).toEqual([]);
    expect(extractValues('"=== ==="', "a.md")).toEqual([]);
    expect(extractValues("`MAX_ITEMS`", "a.md")).toEqual(["MAX_ITEMS"]);
  });

  it("숫자는 단위가 붙어도 같은 값, 다른 숫자 안에 든 것은 아니다", () => {
    expect(hasLiteral("10초 안에", "10")).toBe(true);
    expect(hasLiteral("timeout 10s", "10")).toBe(true);
    expect(hasLiteral("v10x", "10")).toBe(false);
    expect(hasLiteral("100", "10")).toBe(false);
    expect(hasLiteral("1.10", "10")).toBe(false);
    expect(nameWords("SEARCH_TIMEOUT_SECONDS")).toEqual(["search", "timeout", "seconds"]);
    expect(nameWords("maxRetryLimit")).toEqual(["retry", "limit"]);
  });

  it("기록 줄", () => {
    const lines = [
      "# 문서",
      "| 날짜 | 내용 |",
      "| --- | --- |",
      "| 1월 | 10초 |",
      "## 지금",
      "10초",
    ];
    expect(isRecordLine(lines, 4)).toBe(true);
    expect(isRecordLine(lines, 6)).toBe(false);
  });
});
