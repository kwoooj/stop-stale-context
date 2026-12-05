// 규칙을 한 레포 상태에 모두 돌리고, 세기와 예외를 붙인다. 범위(이 커밋·이 PR·기준선)는 check.ts가 고른다.
import { type Config, type RuleName, severityOf } from "./config.js";
import type { FileDiff } from "./diff.js";
import { readHeader, readTopics } from "./doc.js";
import { matchAny } from "./glob.js";
import { covers, type Directive, isRuleName, parseDirectives } from "./ignore.js";
import { finishedDoc, header, oneMain, staleResult } from "./rules/docs.js";
import { leftoverValue } from "./rules/leftover.js";
import { deadOption } from "./rules/options.js";
import type { Context, Doc, Finding, Raw, Rule } from "./rules/types.js";
import type { Snapshot } from "./snapshot.js";

const RULES: [RuleName, Rule][] = [
  ["header", header],
  ["finished-doc", finishedDoc],
  ["one-main", oneMain],
  ["stale-result", staleResult],
  ["leftover-value", leftoverValue],
  ["dead-option", deadOption],
];

/** 이번 변경에서 나오는 규칙: 예외가 지금 걸리지 않아도 쓸모없다고 하지 않는다 */
const CHANGE_RULES: RuleName[] = ["leftover-value"];

export function makeContext(snap: Snapshot, config: Config, change: FileDiff[] = []): Context {
  const t = (ko: string, en: string) => (config.lang === "en" ? en : ko);
  const topicsText = snap.text(config.topics);
  const docs: Doc[] = [];
  for (const file of snap.files) {
    if (!/\.mdx?$/i.test(file)) continue;
    const text = snap.text(file);
    if (text === undefined) continue;
    const h = readHeader(text);
    docs.push({ file, text, header: h, excluded: matchAny(file, config.docsExclude) });
  }
  return {
    snap,
    config,
    ...(topicsText !== undefined ? { topics: readTopics(config.topics, topicsText) } : {}),
    docs,
    change,
    t,
  };
}

const finding = (rule: RuleName, severity: Finding["severity"], r: Raw): Finding => {
  const { kind, ...rest } = r;
  return { rule, severity, ...rest, key: `${rule}|${r.file}|${kind}` };
};

/** 모든 규칙을 돌린다. 예외로 끝낸 문제는 빼지 않고 `ignored`를 붙인다 */
export function runRules(ctx: Context): Finding[] {
  const { config, snap, t } = ctx;
  const found: Finding[] = [];
  for (const [name, rule] of RULES) {
    const sev = severityOf(config, name);
    if (sev === "off") continue;
    for (const r of rule(ctx)) found.push(finding(name, sev, r));
  }
  const directives: Directive[] = snap.files.flatMap((f) => {
    const text = snap.text(f);
    return text === undefined ? [] : parseDirectives(f, text);
  });
  for (const f of found) {
    const d = directives.find((x) => covers(x, f));
    if (d?.reason) f.ignored = d.reason;
  }
  const sev = severityOf(config, "ignore-reason");
  if (sev === "off") return found;
  const problem = (d: Directive, kind: string, what: string, todo: string) =>
    found.push(
      finding("ignore-reason", sev, {
        kind: `${kind}|${d.rule ?? ""}|${d.reason ?? ""}`,
        file: d.file,
        line: d.line,
        what,
        todo,
      }),
    );
  const how = t("`stale-ignore <규칙>: 이유`", "`stale-ignore <rule>: reason`");
  for (const d of directives) {
    if (!isRuleName(d.rule)) {
      problem(
        d,
        "rule",
        d.rule
          ? t(`예외에 없는 규칙 이름: ${d.rule}`, `unknown rule in exception: ${d.rule}`)
          : t("예외에 규칙 이름이 없음", "exception without a rule name"),
        t(`${how} 모양으로 규칙 이름을 적는다`, `name the rule: ${how}`),
      );
      continue;
    }
    if (!d.reason) {
      problem(
        d,
        "reason",
        t(`예외(${d.rule})에 이유가 없음`, `exception (${d.rule}) without a reason`),
        t(`${how}처럼 그대로 둘 이유를 한 줄 적는다`, `write why it stays: ${how}`),
      );
      continue;
    }
    if (CHANGE_RULES.includes(d.rule) || severityOf(config, d.rule) === "off") continue;
    if (!found.some((f) => f.ignored !== undefined && covers(d, f))) {
      problem(
        d,
        "unused",
        t(
          `더 이상 걸리지 않는 예외(${d.rule})`,
          `exception (${d.rule}) no longer matches anything`,
        ),
        t("예외 줄을 지운다", "remove the exception"),
      );
    }
  }
  return found;
}
