// leftover-value: 이번 변경이 바꾼 값(지운 줄에만 있고 더한 줄에는 없는 값)이 레포 다른 곳에 남았는지 찾는다.
// 두 갈래: ① 문서에서 고친 값·문장·코드 이름·경로가 다른 곳에 남음 ② 코드·설정에서 `이름 = 값`의 값을 바꿨는데
// 그 이름(또는 이름의 단어)과 옛 값이 같은 줄에 남음. 기록 문서와 기록 줄(변경 이력, 날짜 붙은 항목)은 고칠 곳이 아니다.

import path from "node:path";
import type { FileDiff } from "../diff.js";
import { matchAny } from "../glob.js";
import { splitComment } from "../ignore.js";
import { josa } from "../josa.js";
import type { Raw, Rule } from "./types.js";

/** 테스트 파일. 테스트를 고쳐도 제품의 사실이 바뀐 것이 아니다 */
export const TEST_FILE =
  /(?:^|\/)(?:tests?|__tests__|spec)\/|[._-](?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:py|go)$|(?:^|\/)test_[^/]*\.py$|(?:^|\/)conftest\.py$/;
export const CODE_FILE = /\.(?:py|pyi|[cm]?[jt]sx?|sh|java|kts?|go|rb|rs)$/;
const isMarkdown = (f: string) => /\.mdx?$/i.test(f);

const UNIT =
  "(?:초|분|시간|일|개|회|건|배|%|ms|secs?|seconds?|mins?|minutes?|hours?|days?|[KMGT]B)(?![A-Za-z])";
const PATTERNS = {
  code: /`([^`\n]{2,80})`/g,
  unitNumber: new RegExp(`\\d[\\d,]*(?:\\.\\d+)?\\s?${UNIT}`, "g"),
  thousands: /\d{1,3}(?:,\d{3})+/g,
  constant: /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g,
  path: /[\w.-]+(?:\/[\w.-]+)+\.(?:md|ts|tsx|js|mjs|cjs|py|json|sh|ya?ml|toml)\b/g,
  quote: /“([^”\n]{4,40})”|"([^"\n]{4,40})"/g,
};
const CODE_NAME = /^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/;

/** 통째로 복사됐는지 볼 문장의 최소 길이(글자) */
const MIN_SENTENCE = 30;
/** 옮겨 적은 줄로 볼 최소 길이 */
const MIN_MOVED = 10;
/** 이보다 많은 곳에 있는 값은 흔한 값이라 알리지 않는다 */
export const COMMON = 20;

const lineBody = (text: string) =>
  text
    .trim()
    .replace(/^(?:[-*>]|\d+\.)\s+/, "")
    .replace(/^\|\s*/, "")
    .replace(/\s*\|$/, "")
    .trim();

function sentences(text: string): string[] {
  return text
    .split("|")
    .flatMap((cell) => cell.split(/(?<=[.!?])\s+/))
    .map((p) =>
      p
        .trim()
        .replace(/^(?:#{1,6}|[-*>]|\d+\.)\s+/, "")
        .trim(),
    )
    .filter((p) => [...p].length >= MIN_SENTENCE);
}

/** 한 줄에서 "다른 곳에 적힐 만한 값". 코드 파일은 상수 이름과 경로만 */
export function extractValues(text: string, file: string): string[] {
  const out = new Set<string>();
  const add = (v: string | undefined) => {
    const s = v?.trim();
    // 글자도 숫자도 없는 것(`-----` 같은 줄)은 값이 아니다
    if (s && s.length >= 3 && /[\p{L}\p{N}]/u.test(s)) out.add(s);
  };
  for (const m of text.matchAll(PATTERNS.constant)) add(m[0]);
  for (const m of text.matchAll(PATTERNS.path)) add(m[0]);
  if (!isMarkdown(file)) return [...out];
  for (const m of text.matchAll(PATTERNS.code)) add(m[1]);
  for (const m of text.matchAll(PATTERNS.unitNumber)) {
    // "3일차"의 "3일"은 값이 아니다
    if (text[(m.index ?? 0) + m[0].length] === "차") continue;
    add(m[0]);
  }
  for (const m of text.matchAll(PATTERNS.thousands)) add(m[0]);
  for (const m of text.matchAll(PATTERNS.quote)) add(m[1] ?? m[2]);
  for (const p of sentences(text)) add(p);
  const heading = text.match(/^\s*#{1,6}\s+(.+?)\s*$/);
  for (const part of heading?.[1]?.split(/\s*[·—|:()[\]]\s*|\s+-\s+/) ?? []) {
    if (part.length >= 4 && !/^[\d/ ]+$/.test(part)) add(part);
  }
  return [...out];
}

interface Changed {
  value: string;
  from: Set<string>;
}

/** 고쳐 쓴 줄(덩어리에 더한 줄이 있음)에서 사라지고, 변경의 더한 줄에 다시 나오지 않는 값 */
export function changedValues(diffs: FileDiff[], records: readonly string[]): Changed[] {
  const isRecord = (f: string) => matchAny(f, records);
  const describes = (d: FileDiff) => isRecord(d.file) || (d.created && isMarkdown(d.file));
  const added = (files: FileDiff[]) =>
    files.flatMap((d) => d.hunks.flatMap((h) => h.added.map((a) => a.text)));
  const addedText = added(diffs.filter((d) => !describes(d))).join("\n");
  const describedLines = added(diffs.filter(describes)).map(lineBody);
  // 줄을 통째로 기록으로 옮긴 것은 이동이다
  const moved = (line: string) => {
    const body = lineBody(line);
    return [...body].length >= MIN_MOVED && describedLines.some((l) => l.startsWith(body));
  };
  const found = new Map<string, Changed>();
  for (const d of diffs) {
    if (isRecord(d.file) || TEST_FILE.test(d.file)) continue;
    for (const h of d.hunks) {
      if (h.added.length === 0) continue;
      for (const r of h.removed) {
        if (moved(r.text)) continue;
        for (const value of extractValues(r.text, d.file)) {
          if (addedText.includes(value)) continue;
          const c = found.get(value) ?? { value, from: new Set() };
          c.from.add(d.file);
          found.set(value, c);
        }
      }
    }
  }
  return [...found.values()];
}

export interface LiteralChange {
  name: string;
  old: string;
  now: string;
  file: string;
}

// `NAME = 10`, `name: 10`, `"name": 10`, `name: int = 10`, `NAME=10`(.env)
const ASSIGN =
  /^\s*(?:export\s+)?(?:(?:const|let|var|readonly|static|final)\s+)?["']?([A-Za-z_][\w]*)["']?\s*(?::\s*[\w[\]|. ]+?\s*)?(?:=|:)\s*(-?\d[\d_]*(?:\.\d+)?|"[^"\n]{1,60}"|'[^'\n]{1,60}')\s*[,;]?\s*(?:(?:#|\/\/).*)?$/;

/**
 * JSX 속성 한 줄(`className="mt-4 w-full"`, `label='저장'`). 값 정의가 아니라 화면 속성이다.
 * 키워드가 없고 등호 양쪽에 띄어쓰기가 없으며 끝에 `;`이 없다. 과거 재생에서 이 줄이 틀린 경고의 3분의 1이었다
 */
const JSX_FILE = /\.[jt]sx$/;
const JSX_ATTR = /^\s*[A-Za-z_][\w-]*=["'][^"'\n]*["']\s*$/;
const isJsxAttr = (file: string, text: string) => JSX_FILE.test(file) && JSX_ATTR.test(text);

/** 코드·설정 파일에서 같은 이름의 값을 바꾼 곳 */
export function literalChanges(diffs: FileDiff[], records: readonly string[]): LiteralChange[] {
  const out: LiteralChange[] = [];
  for (const d of diffs) {
    if (isMarkdown(d.file) || TEST_FILE.test(d.file) || matchAny(d.file, records)) continue;
    for (const h of d.hunks) {
      const now = new Map<string, string>();
      for (const a of h.added) {
        if (isJsxAttr(d.file, a.text)) continue;
        const m = a.text.match(ASSIGN);
        if (m?.[1] && m[2]) now.set(m[1], m[2]);
      }
      for (const r of h.removed) {
        if (isJsxAttr(d.file, r.text)) continue;
        const m = r.text.match(ASSIGN);
        if (!m?.[1] || !m[2]) continue;
        const next = now.get(m[1]);
        if (next !== undefined && next !== m[2]) {
          out.push({ name: m[1], old: m[2], now: next, file: d.file });
        }
      }
    }
  }
  return out;
}

const unquote = (v: string) => v.replace(/^["']|["']$/g, "").replace(/_/g, "");

/** 이름의 단어(카멜·뱀 표기를 나눔). 흔한 단어는 뺀다 */
const STOP = new Set([
  "default",
  "value",
  "values",
  "config",
  "setting",
  "settings",
  "option",
  "options",
  "enable",
  "enabled",
  "const",
  "max",
  "min",
]);
export function nameWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 4 && !STOP.has(w));
}

/** 줄에 옛 값이 따로 떨어진 낱말로 있는가. 숫자는 뒤에 단위가 붙어도 된다(10초, 10s) */
export function hasLiteral(text: string, literal: string): boolean {
  const v = unquote(literal);
  const esc = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = /^-?\d/.test(v)
    ? new RegExp(
        `(?<![\\w.])${esc}(?![\\d]|\\.\\d)(?=\\s?(?:ms|s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|d|days?|[KMGT]B|x)\\b|[^A-Za-z]|$)`,
      )
    : new RegExp(`(?<![\\w])${esc}(?![\\w])`);
  return re.test(text);
}

/** 값 앞뒤가 영문·숫자로 이어지지 않는 자리가 있는가("WORKERS"가 "POD_WORKERS" 안에 걸리지 않게) */
export function wholeWord(text: string, value: string): boolean {
  const ascii = (c: string | undefined) => c !== undefined && /[A-Za-z0-9_]/.test(c);
  const startsAscii = ascii(value[0]);
  const endsAscii = ascii(value[value.length - 1]);
  for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + 1)) {
    const okBefore = !startsAscii || !ascii(text[at - 1]);
    const okAfter = !endsAscii || !ascii(text[at + value.length]);
    if (okBefore && okAfter) return true;
  }
  return false;
}

const HISTORY_HEADING = /변경\s*이력|바꾼\s*기록|이력|history|changelog|release notes/i;
const HISTORY_CELL = /^(날짜|버전|일자|date|version)$/i;
const DATE = /\b20\d{2}-\d{2}-\d{2}\b/;
const cells = (s: string) =>
  s
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

/** 현행 문서 속 기록 줄(그때의 사실): 날짜로 시작하는 항목, 이력 표의 행, 이력·날짜 절 */
export function isRecordLine(lines: readonly string[], line: number): boolean {
  const i = line - 1;
  const t = (lines[i] ?? "").trim();
  if (/^(?:-|\*|\||>)\s*20\d{2}-\d{2}-\d{2}/.test(t)) return true;
  if (t.startsWith("|")) {
    let h = i;
    while (h > 0 && (lines[h - 1] ?? "").trim().startsWith("|")) h--;
    if (h < i && cells(lines[h] ?? "").some((c) => HISTORY_CELL.test(c))) return true;
  }
  let level = 7;
  let fence = false;
  for (let k = i; k >= 0 && level > 1; k--) {
    const raw = lines[k] ?? "";
    if (raw.trimStart().startsWith("```")) fence = !fence;
    if (fence) continue;
    const m = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (!m || (m[1] ?? "").length >= level) continue;
    level = (m[1] ?? "").length;
    if (HISTORY_HEADING.test(m[2] ?? "") || DATE.test(m[2] ?? "")) return true;
  }
  return false;
}

/** 코드 한 줄이 이 이름을 정의하는가 */
function definesName(file: string, text: string, name: string): boolean {
  const { code: c } = splitComment(file, text);
  return (
    new RegExp(
      `\\b(?:const|let|var|val|final|static|def|class|enum|type|interface)\\b[^=(\\n]*\\b${name}\\b`,
    ).test(c) || new RegExp(`^\\s*${name}\\s*[:=]`).test(c)
  );
}

const inComment = (file: string, text: string, value: string) => {
  if (/^\s*\*/.test(text)) return true;
  const { code: c, comment } = splitComment(file, text);
  return comment.includes(value) && !c.includes(value);
};

interface Hit {
  file: string;
  line: number;
  text: string;
}

export const leftoverValue: Rule = (ctx) => {
  const { snap, config, change, t } = ctx;
  if (change.length === 0) return [];
  const records = config.records;
  const addedAt = new Set(
    change.flatMap((d) => d.hunks.flatMap((h) => h.added.map((a) => `${d.file}:${a.line}`))),
  );
  const searchable = snap.files.filter((f) => !matchAny(f, records) && snap.text(f) !== undefined);
  const linesCache = new Map<string, string[]>();
  const linesOf = (f: string) => {
    let l = linesCache.get(f);
    if (!l) {
      l = (snap.text(f) ?? "").split("\n");
      linesCache.set(f, l);
    }
    return l;
  };
  const search = (match: (text: string) => boolean, files = searchable): Hit[] => {
    const hits: Hit[] = [];
    for (const f of files) {
      linesOf(f).forEach((text, i) => {
        if (!addedAt.has(`${f}:${i + 1}`) && match(text)) hits.push({ file: f, line: i + 1, text });
      });
    }
    return hits.filter((h) => !(isMarkdown(h.file) && isRecordLine(linesOf(h.file), h.line)));
  };
  const names = new Set(snap.files.map((f) => f.split("/").pop() ?? f));
  const out: Raw[] = [];
  const todo = t(
    "같은 사실이면 이 변경에서 함께 고친다. 글자만 같고 뜻이 다르면 stale-ignore에 이유를 적는다",
    "if it is the same fact, fix it in this change; if not, stale-ignore with a reason",
  );
  const seen = new Set<string>();
  const push = (hits: Hit[], value: string, from: string[], what: string) => {
    if (hits.length === 0 || hits.length > COMMON) return;
    for (const h of hits) {
      // 한 줄은 한 번만 알린다(문서 값과 코드 값이 같은 줄을 가리킬 때)
      if (seen.has(`${h.file}:${h.line}`)) continue;
      seen.add(`${h.file}:${h.line}`);
      out.push({
        kind: `${value}|${h.line}`,
        file: h.file,
        line: h.line,
        related: from,
        fromChange: true,
        what,
        todo,
      });
    }
  };

  // ① 문서·코드 이름·경로
  for (const { value, from } of changedValues(change, records)) {
    const fromList = [...from];
    if (isTrackedPath(value, snap.exists, names, fromList)) continue;
    const found = search(
      (text) => text.includes(value) && wholeWord(text, value),
      searchable.filter((f) => !TEST_FILE.test(f)),
    );
    // 문서에서만 지운 값이 코드·설정에 아직 있으면 살아 있는 값이다
    if (fromList.every(isMarkdown) && found.some((h) => !isMarkdown(h.file))) continue;
    const codeName = CODE_NAME.test(value) && fromList.every((f) => CODE_FILE.test(f));
    if (codeName && found.some((h) => CODE_FILE.test(h.file) && definesName(h.file, h.text, value)))
      continue;
    const hits = (
      codeName
        ? found.filter((h) => !CODE_FILE.test(h.file) || inComment(h.file, h.text, value))
        : found
    ).filter((h) => !TEST_FILE.test(h.file));
    const short = [...value].length > 40 ? `${[...value].slice(0, 40).join("")}…` : value;
    push(
      hits,
      value,
      fromList,
      t(
        `바꾼 값 ${josa(`"${short}"`, "이/가")} 남음(${fromList.join(", ")}에서 바꿈)`,
        `changed value "${short}" is left here (changed in ${fromList.join(", ")})`,
      ),
    );
  }

  // ② 코드·설정의 `이름 = 값`
  for (const c of literalChanges(change, records)) {
    const words = nameWords(c.name);
    const found = search(
      (text) => {
        if (!hasLiteral(text, c.old)) return false;
        if (wholeWord(text, c.name)) return true;
        const lower = text.toLowerCase();
        return words.some((w) => lower.includes(w));
      },
      searchable.filter((f) => !TEST_FILE.test(f)),
    );
    push(
      found,
      `${c.name}=${c.old}`,
      [c.file],
      t(
        `옛 값 ${c.name} = ${josa(c.old, "이/가")} 남음(${c.file}에서 ${josa(c.now, "으로/로")} 바꿈)`,
        `old value ${c.name} = ${c.old} is left here (${c.file} changed it to ${c.now})`,
      ),
    );
  }
  return out;
};

/**
 * 값이 아직 있는 파일·폴더를 가리키는가. 폴더가 붙은 값은 레포 뿌리나 그 값을 적은 파일의 폴더 기준으로 본다.
 * 이름 하나짜리 값은 아무 폴더에 있어도 있는 것으로 본다.
 */
function isTrackedPath(
  value: string,
  exists: (p: string) => boolean,
  names: ReadonlySet<string>,
  from: string[],
): boolean {
  const target = value.replace(/\/$/, "");
  if (!target.includes("/")) return names.has(target) || exists(target);
  return [".", ...from.map((f) => path.posix.dirname(f))].some((base) =>
    exists(path.posix.normalize(path.posix.join(base, target))),
  );
}
