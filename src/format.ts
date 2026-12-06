// 출력: 문제 하나에 한 줄 `기호 위치  무엇 → 할 일  규칙이름`. 막음(✗)이 먼저, 경고(!)가 뒤.
// 같은 파일이 이어지면 위치는 줄 번호만 쓴다.
import type { CheckResult } from "./check.js";
import type { Lang } from "./config.js";
import type { Finding } from "./rules/types.js";

const tr = (lang: Lang) => (ko: string, en: string) => (lang === "en" ? en : ko);

export function findingLines(fs: Finding[]): string[] {
  const out: string[] = [];
  let lastFile = "";
  for (const f of fs) {
    const mark = f.severity === "fail" ? "✗" : "!";
    const where =
      f.file === lastFile ? `${" ".repeat(f.file.length)}:${f.line}` : `${f.file}:${f.line}`;
    lastFile = f.file;
    out.push(`${mark} ${where}  ${f.what} → ${f.todo}  ${f.rule}`);
  }
  return out;
}

export function summary(r: CheckResult): string {
  const t = tr(r.config.lang);
  const fails = r.open.filter((f) => f.severity === "fail").length;
  const warns = r.open.length - fails;
  const trial = r.config.trial ? t("[시험 모드: 막지 않음] ", "[trial: nothing is blocked] ") : "";
  if (r.mode.kind === "base") {
    const made = r.open.length + r.handled.length;
    if (made === 0) return `${trial}${t("이 PR이 만든 문제 없음", "this PR adds no problems")}`;
    const tail =
      r.open.length > 0
        ? t(
            " → 남은 것을 고치거나 이유를 적어야 머지",
            " → fix the rest or write a reason to merge",
          )
        : "";
    const kinds = r.open.length > 0 ? ` (✗ ${fails} · ! ${warns})` : "";
    return `${trial}${t(
      `이 PR이 만든 문제 ${made} · 끝냄 ${r.handled.length} · 남음 ${r.open.length}`,
      `this PR adds ${made} problems · handled ${r.handled.length} · open ${r.open.length}`,
    )}${kinds}${tail}`;
  }
  const scope =
    r.mode.kind === "staged" ? t("이 커밋이 고친 파일: ", "files in this commit: ") : "";
  if (r.open.length === 0) return `${trial}stale: ${scope}${t("문제 없음", "no problems")}`;
  const block =
    r.open.length > 0 && !r.config.trial
      ? t(" → 고치거나 경고는 이유를 적어야 커밋·머지", " → fix them (or give warnings a reason)")
      : "";
  return `${trial}stale: ${scope}${t(`막음 ${fails} · 경고 ${warns}`, `${fails} failing · ${warns} warning${warns === 1 ? "" : "s"}`)}${block}`;
}

export function formatText(r: CheckResult): string {
  const t = tr(r.config.lang);
  const lines = [summary(r), ...findingLines(r.open)];
  if (r.handled.length > 0 && r.mode.kind !== "base") {
    lines.push(
      t(`예외로 끝낸 것 ${r.handled.length}`, `handled by exceptions: ${r.handled.length}`),
    );
  }
  if (r.baselined.length > 0) {
    lines.push(
      t(
        `기준선의 옛 문제 ${r.baselined.length}개는 막지 않음(목록: stale report --todo)`,
        `${r.baselined.length} old problems in the baseline are not blocked (stale report --todo)`,
      ),
    );
  }
  if (r.open.length > 0) {
    lines.push(
      t(
        "규칙 설명: stale explain <규칙> · 경고를 그대로 둘 때: 그 줄이나 바로 위에 `stale-ignore <규칙>: 이유`",
        "rule help: stale explain <rule> · to keep a warning: `stale-ignore <rule>: reason` on or above the line",
      ),
    );
  }
  return lines.join("\n");
}

/** CI 작업 요약용 마크다운. 파일마다 접는다 */
export function formatMarkdown(r: CheckResult): string {
  const out = ["### stale", "", summary(r), ""];
  const byFile = new Map<string, Finding[]>();
  for (const f of r.open) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  for (const [file, fs] of byFile) {
    out.push(`<details><summary><code>${file}</code> (${fs.length})</summary>`, "");
    for (const f of fs) {
      out.push(
        `- ${f.severity === "fail" ? "✗" : "!"} :${f.line} ${f.what} → ${f.todo} \`${f.rule}\``,
      );
    }
    out.push("", "</details>", "");
  }
  if (r.baselined.length > 0) out.push(`baseline: ${r.baselined.length}`, "");
  return out.join("\n");
}
