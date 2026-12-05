// `git diff -U0` 출력 읽기
import type { Git } from "./git.js";

export interface DiffLine {
  line: number;
  text: string;
}
export interface Hunk {
  removed: DiffLine[];
  added: DiffLine[];
}
export interface FileDiff {
  file: string;
  hunks: Hunk[];
  /** 이 변경이 새로 만든 파일 */
  created?: boolean;
  /** 이 변경이 지운 파일 */
  deleted?: boolean;
}

/** `git diff -U0` 출력을 파일·덩어리 단위로 나눈다 */
export function parseDiff(text: string): FileDiff[] {
  const files: FileDiff[] = [];
  let current: FileDiff | null = null;
  let hunk: Hunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let oldPath = "";
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    if (raw.startsWith("diff --git ")) {
      current = null;
      hunk = null;
      oldPath = "";
      continue;
    }
    if (!hunk && raw.startsWith("--- ")) {
      oldPath = raw.slice(4).replace(/^a\//, "");
      continue;
    }
    if (!hunk && raw.startsWith("+++ ")) {
      const p = raw.slice(4);
      const file = p === "/dev/null" ? oldPath : p.replace(/^b\//, "");
      current = {
        file,
        hunks: [],
        ...(oldPath === "/dev/null" ? { created: true } : {}),
        ...(p === "/dev/null" ? { deleted: true } : {}),
      };
      files.push(current);
      continue;
    }
    const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (m && current) {
      oldLine = Number(m[1]);
      newLine = Number(m[2]);
      hunk = { removed: [], added: [] };
      current.hunks.push(hunk);
      continue;
    }
    if (!hunk) continue;
    if (raw.startsWith("-")) hunk.removed.push({ line: oldLine++, text: raw.slice(1) });
    else if (raw.startsWith("+")) hunk.added.push({ line: newLine++, text: raw.slice(1) });
    else if (raw.startsWith("diff ")) hunk = null;
  }
  return files;
}

const DIFF = ["-U0", "--no-color", "--no-ext-diff", "--no-renames"];

/** 커밋 안 한 변경(작업 트리 대 HEAD). 커밋이 없으면 빈 목록 */
export function worktreeChange(git: Git): FileDiff[] {
  if (!git.test(["rev-parse", "--verify", "--quiet", "HEAD"])) return [];
  return parseDiff(git(["diff", "HEAD", ...DIFF]));
}

/** 스테이징한 변경(커밋 훅) */
export function stagedChange(git: Git): FileDiff[] {
  return parseDiff(git(["diff", "--cached", ...DIFF]));
}

/** 기준 커밋 뒤 작업 트리까지의 변경(PR) */
export function changeSince(git: Git, base: string): FileDiff[] {
  return parseDiff(git(["diff", base, ...DIFF]));
}
