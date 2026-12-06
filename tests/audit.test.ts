import { describe, expect, it } from "vitest";
import { auditPrompt, auditTargets, parsePart, slicePart } from "../src/audit.js";
import { parseConfig } from "../src/config.js";
import { memorySnapshot } from "../src/snapshot.js";

const head = (role: string) => `---\nrole: ${role}\ntopic: app/search\n---\n# 문서\n`;

const SNAP = memorySnapshot({
  "README.md": "# 앱\n",
  "docs/search.md": head("current"),
  "docs/plans/next.md": head("plan"),
  "docs/old-result.md": head("record"),
  "docs/records/2026-01.md": "# 지난 기록\n",
  "src/search.ts": "export const X = 1;\n",
});

describe("stale audit", () => {
  it("기록 폴더와 기록 문서는 빼고, 나머지 문서를 역할과 함께 대상으로 삼는다", () => {
    const docs = auditTargets(SNAP, parseConfig("records: [docs/records/]\n"));
    expect(docs).toEqual([
      { file: "README.md", role: undefined },
      { file: "docs/plans/next.md", role: "plan" },
      { file: "docs/search.md", role: "current" },
    ]);
  });

  it("지시문에 근거 기준, 다른 말로 쓴 문장, 내지 않는 것, 대상 목록이 들어간다", () => {
    const config = parseConfig("records: [docs/records/]\n");
    const text = auditPrompt(auditTargets(SNAP, config), config);
    expect(text).toContain("근거 줄을 직접 열어 확인한 것만 낸다. 확실하지 않으면 넣지 않는다.");
    expect(text).toContain(
      "글자 그대로 남은 옛 값뿐 아니라, 같은 사실을 다른 말로 다시 적은 문장도 본다.",
    );
    expect(text).not.toContain("이미 찾는다");
    expect(text).toContain(
      "날짜가 붙은 변경 이력 행과 기록 문서(role: record, 기록 폴더: docs/records/)",
    );
    expect(text).toContain("role: plan");
    expect(text).toContain("파일을 고치지 않는다.");
    expect(text).toContain("대상 문서 (3개):");
    expect(text).toContain("- README.md (머리말 없음)");
    expect(text).toContain("- docs/search.md (current)");
    expect(text).not.toContain("docs/old-result.md");
  });

  it("--part로 경로 순서를 지켜 고르게 나눈다", () => {
    expect(parsePart("2/4")).toEqual([2, 4]);
    expect(parsePart("5/4")).toBeUndefined();
    expect(parsePart("0/4")).toBeUndefined();
    expect(parsePart("a")).toBeUndefined();
    const items = [1, 2, 3, 4, 5, 6, 7];
    const parts = [1, 2, 3].map((p) => slicePart(items, p, 3));
    expect(parts).toEqual([
      [1, 2],
      [3, 4],
      [5, 6, 7],
    ]);
    expect(parts.flat()).toEqual(items);
  });

  it("묶음 번호와 영어 지시문", () => {
    const config = parseConfig("lang: en\n");
    const text = auditPrompt([{ file: "a.md", role: undefined }], config, [1, 2]);
    expect(text).toContain("Do not edit any file.");
    expect(text).toContain("Target documents (1 · 1/2):");
    expect(text).toContain("- a.md (no header)");
  });
});
