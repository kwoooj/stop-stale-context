// stale audit: 규칙이 못 찾는 낡은 문장(같은 사실을 다른 말로 다시 쓴 것)을 에이전트가 찾게 하는 조사 지시문을 낸다.
// 도구는 LLM을 부르지 않는다. 지시문을 사용자의 에이전트에 넘긴다(`stale audit | claude -p`).
// 레포에 파일로 깔지 않는다: 깐 사본은 도구가 나아져도 그대로 남아 그 자체가 낡은 맥락이 된다.
import type { Config, Lang } from "./config.js";
import { readHeader } from "./doc.js";
import { matchAny } from "./glob.js";
import type { Snapshot } from "./snapshot.js";

export interface AuditDoc {
  file: string;
  /** 머리말의 role. 머리말이 없으면 undefined */
  role: string | undefined;
}

/** 조사 대상: 기록 폴더 밖, 기록(role: record)이 아닌 모든 마크다운 문서 */
export function auditTargets(snap: Snapshot, config: Config): AuditDoc[] {
  const out: AuditDoc[] = [];
  for (const file of snap.files) {
    if (!/\.mdx?$/i.test(file) || matchAny(file, config.records)) continue;
    const text = snap.text(file);
    if (text === undefined) continue;
    const role = readHeader(text).data.role;
    if (role === "record") continue;
    out.push({ file, role: typeof role === "string" ? role : undefined });
  }
  return out;
}

/** `2/4` → [2, 4]. 잘못된 값이면 undefined */
export function parsePart(value: string): [number, number] | undefined {
  const m = /^(\d+)\/(\d+)$/.exec(value.trim());
  if (!m) return undefined;
  const part = Number(m[1]);
  const total = Number(m[2]);
  return part >= 1 && total >= 1 && part <= total ? [part, total] : undefined;
}

/** 경로 순서를 지켜 고르게 나눈 묶음 중 part번째(1부터). 같은 폴더 문서가 한 묶음에 모인다 */
export function slicePart<T>(items: readonly T[], part: number, total: number): T[] {
  const start = Math.floor(((part - 1) * items.length) / total);
  const end = Math.floor((part * items.length) / total);
  return items.slice(start, end);
}

const roleLabel = (role: string | undefined, lang: Lang) =>
  role ?? (lang === "en" ? "no header" : "머리말 없음");

export function auditPrompt(
  docs: readonly AuditDoc[],
  config: Config,
  part?: [number, number],
): string {
  const records = config.records.length > 0 ? config.records.join(", ") : "-";
  const list = docs.map((d) => `- ${d.file} (${roleLabel(d.role, config.lang)})`);
  const which = part ? ` · ${part[0]}/${part[1]}` : "";
  if (config.lang === "en") {
    return [
      "You review this repository for stale sentences. Read every target document below yourself, and find sentences that contradict the current code or settings, or a document or commit written after that sentence.",
      "",
      "Evidence",
      '- Evidence is a line of current code or settings (file:line), or a line of a document written later than the sentence (file:line), or a later commit. Judge "later" from dates or version marks in the documents, or from git log.',
      "- Report only what you confirmed by opening the evidence line. If you are not sure, leave it out.",
      "",
      "What to look for",
      "- Not only old values left word for word, but also sentences that state the same fact in other words.",
      "- Old results, verdicts or measurements that disagree with a later re-measurement.",
      "",
      "What not to report",
      `- Dated change-history rows and record documents (role: record, records folders: ${records}). They were true on that day.`,
      "- Plans for features not built yet (role: plan). Report them only if there is evidence the plan was changed or dropped.",
      "",
      "Do not edit any file. Answer with one table only:",
      "| doc:line | stale sentence | evidence (file:line or commit) | what disagrees |",
      "",
      `Target documents (${docs.length}${which}):`,
      ...list,
    ].join("\n");
  }
  return [
    "너는 이 레포의 낡은 문장을 찾는 검토자다. 아래 대상 문서를 직접 다 읽고, 지금 코드·설정이나 그 문장보다 나중에 쓴 문서·커밋과 어긋나는 문장을 찾아라.",
    "",
    "근거",
    "- 근거는 지금 코드·설정의 줄(파일:줄)이거나, 그 문장보다 나중에 쓴 문서의 줄(파일:줄)이나 나중 커밋이다. 나중인지는 문서의 날짜·버전 표시나 git log로 판단한다.",
    "- 근거 줄을 직접 열어 확인한 것만 낸다. 확실하지 않으면 넣지 않는다.",
    "",
    "볼 것",
    "- 글자 그대로 남은 옛 값뿐 아니라, 같은 사실을 다른 말로 다시 적은 문장도 본다.",
    "- 옛날에 잰 결과·판정·측정값이 나중에 다시 잰 결과와 어긋나는 문장.",
    "",
    "내지 않는 것",
    `- 날짜가 붙은 변경 이력 행과 기록 문서(role: record, 기록 폴더: ${records}). 그날의 사실이다.`,
    "- 아직 만들지 않은 기능을 계획으로 적은 문장(role: plan). 그 계획이 바뀌거나 버려졌다는 근거가 있을 때만 낸다.",
    "",
    "파일을 고치지 않는다. 답은 아래 표 하나만:",
    "| 문서:줄 | 낡은 문장 | 근거(파일:줄 또는 커밋) | 어긋나는 점 |",
    "",
    `대상 문서 (${docs.length}개${which}):`,
    ...list,
  ].join("\n");
}

/** 사람에게 보이는 안내. 지시문만 에이전트로 넘어가게 표준 오류로 낸다 */
export function auditGuide(count: number, lang: Lang): string {
  return lang === "en"
    ? [
        `stale audit: ${count} target documents. Pass this prompt to your agent, e.g. stale audit | claude -p`,
        "- Results differ between runs: run it twice and merge.",
        "- Many documents? Split with --part 1/4, --part 2/4, ...",
        "- Fix only what a person confirmed by opening the doc line and the evidence line side by side.",
      ].join("\n")
    : [
        `stale audit: 대상 문서 ${count}개. 이 지시문을 에이전트에게 넘긴다(예: stale audit | claude -p)`,
        "- 돌릴 때마다 찾는 것이 달라 두 번 돌려 합친다.",
        "- 문서가 많으면 --part 1/4, --part 2/4 … 처럼 나눈다.",
        "- 문서 줄과 근거 줄을 나란히 열어 사람이 확인한 것만 고친다.",
      ].join("\n");
}
