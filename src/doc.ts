// 문서 머리말(YAML front matter)과 주제 목록(topics.yml) 읽기
import { isMap, isScalar, LineCounter, type Pair, parse, parseDocument } from "yaml";

export const ROLES = ["current", "plan", "record", "compare", "view"] as const;
export type Role = (typeof ROLES)[number];
export const PLAN_STATUSES = ["active", "done", "dropped"] as const;

export interface Header {
  /** 첫 줄이 `---`인 머리말 블록이 있는가 */
  present: boolean;
  data: Record<string, unknown>;
  /** 키가 적힌 줄(1부터) */
  lines: Record<string, number>;
  /** 머리말 블록이 끝나는 줄(닫는 `---`), 없으면 0 */
  end: number;
  /** YAML 읽기 실패 */
  error?: string;
}

export function readHeader(text: string): Header {
  const lines = text.split("\n");
  const none: Header = { present: false, data: {}, lines: {}, end: 0 };
  if (lines[0]?.trim() !== "---") return none;
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l));
  if (end < 0) return { ...none, present: true, error: "unclosed" };
  const keyLines: Record<string, number> = {};
  lines.slice(1, end).forEach((l, i) => {
    const m = l.match(/^([A-Za-z_][\w-]*)\s*:/);
    if (m?.[1] && !(m[1] in keyLines)) keyLines[m[1]] = i + 2;
  });
  const base = { present: true, lines: keyLines, end: end + 1 };
  try {
    const data = parse(lines.slice(1, end).join("\n")) ?? {};
    if (typeof data !== "object" || Array.isArray(data)) {
      return { ...base, data: {}, error: "not a map" };
    }
    return { ...base, data: data as Record<string, unknown> };
  } catch (e) {
    return { ...base, data: {}, error: (e as Error).message.split("\n")[0] ?? "yaml" };
  }
}

export interface Topic {
  /** `<분류>/<주제>` */
  id: string;
  /** 메인 문서 경로. 아직 없으면 null */
  main: string | null;
  line: number;
}

export interface Topics {
  path: string;
  topics: Map<string, Topic>;
  error?: { line: number; message: string };
}

const keyName = (p: Pair) => String(isScalar(p.key) ? p.key.value : p.key);

/**
 * topics.yml: 분류(위) 아래 주제(아래), 주제마다 메인 문서 경로 하나.
 * ```yaml
 * operations:
 *   ci: docs/operations/ci.md
 *   deploy: { main: docs/operations/deploy.md }
 * ```
 */
export function readTopics(file: string, text: string): Topics {
  const counter = new LineCounter();
  const doc = parseDocument(text, { lineCounter: counter });
  const topics = new Map<string, Topic>();
  const fail = (line: number, message: string): Topics => ({
    path: file,
    topics,
    error: { line, message },
  });
  const first = doc.errors[0];
  if (first) return fail(counter.linePos(first.pos[0]).line, first.message.split("\n")[0] ?? "");
  const lineOf = (pair: Pair) =>
    isScalar(pair.key) && pair.key.range ? counter.linePos(pair.key.range[0]).line : 1;
  if (doc.contents === null) return { path: file, topics };
  if (!isMap(doc.contents)) return fail(1, "not a map");
  for (const cat of doc.contents.items as Pair[]) {
    if (!isMap(cat.value)) return fail(lineOf(cat), `${keyName(cat)}: topics must be a map`);
    for (const t of cat.value.items as Pair[]) {
      const v = t.value;
      let main: string | null = null;
      if (isScalar(v) && typeof v.value === "string" && v.value.trim()) main = v.value.trim();
      else if (isMap(v)) {
        const m = v.get("main");
        if (typeof m === "string" && m.trim()) main = m.trim();
      }
      const id = `${keyName(cat)}/${keyName(t)}`;
      topics.set(id, { id, main, line: lineOf(t) });
    }
  }
  return { path: file, topics };
}
