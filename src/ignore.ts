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
  if (/^\s*(?:\*|<!--)/.test(line)) return true;
  const markers = HASH.test(file)
    ? ["#"]
    : SLASH.test(file)
      ? ["//", "/*"]
      : ["#", "//", "/*", "<!--"];
  const start = commentStart(line, markers);
  return start >= 0 && start < at;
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
