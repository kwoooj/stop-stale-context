// 예외 줄 `stale-ignore <규칙>: 이유`(그 줄과 바로 아래 줄)와 `stale-ignore-file <규칙>: 이유`(파일 전체).
// 이유가 없거나, 없는 규칙이거나, 더 이상 걸리는 것이 없는 예외는 ignore-reason 규칙이 알린다.
import { RULE_NAMES, type RuleName } from "./config.js";

export interface Directive {
  file: string;
  line: number;
  /** 적용할 줄(이 줄, 아래로 첫 내용 줄). 파일 전체면 비어 있다 */
  targets: number[];
  wholeFile: boolean;
  rule?: string;
  reason?: string;
}

const TOKEN = /(?<![\w-])stale-ignore(-file)?(?![\w-])/g;
const HASH =
  /\.(?:py|pyi|sh|bash|ya?ml|toml|ini|cfg|env|example|sample|properties|rb)$|(?:^|\/)(?:Makefile|Dockerfile|Procfile|\.env[\w.-]*)$/i;
const SLASH = /\.(?:[cm]?[jt]sx?|java|kts?|go|rs|gradle|css|scss)$/i;

/** 따옴표 밖에 처음 나오는 주석 표시의 위치. 없으면 -1 */
function commentStart(line: string, markers: string[]): number {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      continue;
    }
    if (markers.some((m) => line.startsWith(m, i))) return i;
  }
  return -1;
}

/** 이 자리가 예외를 적을 수 있는 곳인가(마크다운은 코드 밖, 코드는 주석 안) */
function allowedAt(file: string, line: string, at: number, inFence: boolean): boolean {
  if (/\.mdx?$/i.test(file)) {
    if (inFence) return false;
    const ticks = (line.slice(0, at).match(/`/g) ?? []).length;
    return ticks % 2 === 0;
  }
  const { code } = splitComment(file, line);
  return code.length <= at && code.length < line.length;
}

/** 코드 한 줄을 코드 쪽과 주석 쪽으로 가른다(따옴표 안의 주석 표시는 무시) */
export function splitComment(file: string, line: string): { code: string; comment: string } {
  if (/^\s*(?:\*|<!--)/.test(line)) return { code: "", comment: line };
  const markers = HASH.test(file)
    ? ["#"]
    : SLASH.test(file)
      ? ["//", "/*"]
      : ["#", "//", "/*", "<!--"];
  const at = commentStart(line, markers);
  return at < 0
    ? { code: line, comment: "" }
    : { code: line.slice(0, at), comment: line.slice(at) };
}

const END = /\s*(?:-->|\*\/|"""|''')\s*$/;

export function parseDirectives(file: string, text: string): Directive[] {
  if (!text.includes("stale-ignore")) return [];
  const lines = text.split("\n");
  const out: Directive[] = [];
  let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    for (const m of line.matchAll(TOKEN)) {
      const at = m.index ?? 0;
      if (!allowedAt(file, line, at, fence)) continue;
      const rest = line.slice(at + m[0].length).replace(END, "");
      const r = rest.match(/^\s+([A-Za-z][\w-]*)\s*(?::\s*(.*))?$/);
      // 뒤에 규칙 이름(영문)이 오거나 아무것도 없을 때만 예외 줄이다. "stale-ignore로 끝낸" 같은 설명 글은 아니다
      if (!r && rest.trim() !== "") continue;
      const wholeFile = Boolean(m[1]);
      let next = i + 1;
      while (next < lines.length && (lines[next] ?? "").trim() === "") next++;
      out.push({
        file,
        line: i + 1,
        targets: wholeFile ? [] : [i + 1, next + 1],
        wholeFile,
        ...(r?.[1] ? { rule: r[1] } : {}),
        ...(r?.[2]?.trim() ? { reason: r[2].trim() } : {}),
      });
    }
  });
  return out;
}

export const isRuleName = (s: string | undefined): s is RuleName =>
  (RULE_NAMES as readonly (string | undefined)[]).includes(s);

/** 예외가 이 문제를 끝내는가 */
export const covers = (d: Directive, f: { rule: string; file: string; line: number }) =>
  d.reason !== undefined &&
  d.rule === f.rule &&
  d.file === f.file &&
  (d.wholeFile || d.targets.includes(f.line));
