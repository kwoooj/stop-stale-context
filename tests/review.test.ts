import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";
import { parseConfig } from "../src/config.js";
import { reviewGuide, reviewPrompt, reviewRange } from "../src/review.js";
import { tempRepo } from "./helpers.js";

// 값을 바꾸고 문서는 그대로 둔 PR 하나
function prRepo() {
  const repo = tempRepo();
  repo.write("src/search.ts", "export const SEARCH_TIMEOUT_SECONDS = 10;\n");
  repo.write("docs/guide.md", "# 안내\n\n검색은 10초 뒤 끝난다.\n");
  const base = repo.commit("first");
  repo.write("src/search.ts", "export const SEARCH_TIMEOUT_SECONDS = 30;\n");
  repo.write("docs/records/2026-01.md", "# 지난 기록\n");
  const head = repo.commit("raise timeout");
  return { repo, base, head };
}

afterEach(() => vi.restoreAllMocks());

describe("stale review", () => {
  it("base부터 HEAD까지 바뀐 파일을 모으고, 기록 폴더는 뺀다", () => {
    const { repo, base, head } = prRepo();
    const range = reviewRange(repo.git, parseConfig(""), base);
    expect(range.from).toBe(base);
    expect(range.to).toBe(head);
    expect(range.files).toEqual(["src/search.ts"]);
  });

  it("지시문에 base·head, 할 일, 내지 않는 것, 답 형식, 바뀐 파일이 들어간다", () => {
    const { repo, base, head } = prRepo();
    const config = parseConfig("");
    const text = reviewPrompt(reviewRange(repo.git, config, base), config);
    expect(text).toContain(`base ${base.slice(0, 12)} → head ${head.slice(0, 12)}`);
    expect(text).toContain(`git diff ${base.slice(0, 12)} ${head.slice(0, 12)}`);
    expect(text).toContain("- 레포: ");
    expect(text).toContain("같은 뜻을 다른 말로 쓴 문장도 찾는다");
    expect(text).toContain("한 곳을 찾았다고 멈추지 않는다");
    expect(text).toContain("base에서 이미 틀렸던 문장은 내지 않는다.");
    expect(text).toContain("기록 문서와 기록 폴더(docs/records/)");
    expect(text).toContain("| 문서:줄 | 틀려진 문장 | 근거(base) | 근거(head) | 어긋나는 점 |");
    expect(text).toContain('없으면 "없음" 한 단어만');
    expect(text).toContain("바뀐 파일 (1개, 기록 폴더 제외):\n- src/search.ts");
    expect(text).not.toContain("docs/records/2026-01.md");
  });

  it("PR 브랜치에서는 base와 갈라진 지점부터 본다(base 쪽 새 커밋은 넣지 않는다)", () => {
    const { repo, base } = prRepo();
    repo.git(["checkout", "-q", "-b", "other", base]);
    repo.write("src/other.ts", "export const OTHER = 1;\n");
    repo.commit("other work");
    repo.git(["checkout", "-q", "main"]);
    const range = reviewRange(repo.git, parseConfig(""), "other");
    expect(range.from).toBe(base);
    expect(range.files).toEqual(["src/search.ts"]);
  });

  it("base를 주지 않으면 origin/main이 없을 때 HEAD~1과 비교한다", () => {
    const { repo, base } = prRepo();
    const range = reviewRange(repo.git, parseConfig(""));
    expect(range.base).toBe("HEAD~1");
    expect(range.from).toBe(base);
  });

  it("영어 지시문과 안내", () => {
    const { repo, base } = prRepo();
    const config = parseConfig("lang: en\n");
    const range = reviewRange(repo.git, config, base);
    const text = reviewPrompt(range, config);
    expect(text).toContain("Do not edit any file.");
    expect(text).toContain(
      "| doc:line | wrong sentence | evidence (base) | evidence (head) | what disagrees |",
    );
    expect(text).toContain("Changed files (1, records folders excluded):");
    expect(reviewGuide(range, "en")).toContain("run it twice and merge");
  });

  it("명령: 지시문은 표준 출력, 안내는 표준 오류. 없는 base는 알기 쉬운 오류로 끝난다", async () => {
    const { repo, base } = prRepo();
    const out: string[] = [];
    const err: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: string) => void out.push(s));
    vi.spyOn(console, "error").mockImplementation((s: string) => void err.push(s));
    expect(await main(["review", "--base", base], repo.dir)).toBe(0);
    expect(out.join("\n")).toContain("이 변경 때문에 틀려진 문서 문장을 찾는다");
    expect(err.join("\n")).toContain("stale review:");
    expect(await main(["review", "--base", "no-such-branch"], repo.dir)).toBe(2);
    expect(err.join("\n")).toContain("base를 찾을 수 없다: no-such-branch");
    expect(await main(["review", "--base", base, "--lang", "en"], repo.dir)).toBe(0);
    expect(out.join("\n")).toContain("find document sentences that became wrong");
  });
});
