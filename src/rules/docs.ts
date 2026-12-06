// 문서 규칙: header(역할 머리말), finished-doc(끝난 문서의 자리), one-main(주제당 현행 문서 하나),
// stale-result(결과의 기준 커밋). 머리말과 위치, git 이력만 본다.

import { PLAN_STATUSES, ROLES } from "../doc.js";
import { matchAny } from "../glob.js";
import { josa } from "../josa.js";
import type { Doc, Raw, Rule } from "./types.js";

const TOPIC_FORMAT = /^[\w.-]+\/[\w.-]+$/;

const lineOf = (d: Doc, key: string) => d.header.lines[key] ?? 1;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);
const role = (d: Doc) => str(d.header.data.role);
const topic = (d: Doc) => str(d.header.data.topic);
const covers = (d: Doc): string[] | undefined => {
  const v = d.header.data.covers;
  if (v === undefined) return undefined;
  if (typeof v === "string") return [v];
  return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : undefined;
};
const baseOf = (d: Doc) => {
  const v = d.header.data.base;
  return typeof v === "number" ? String(v) : str(v);
};
const valid = (d: Doc) => d.header.present && !d.header.error;

export const header: Rule = (ctx) => {
  const { t, topics } = ctx;
  const out: Raw[] = [];
  if (topics?.error) {
    out.push({
      kind: "topics-yaml",
      file: topics.path,
      line: topics.error.line,
      what: t(
        `주제 목록을 읽을 수 없음: ${topics.error.message}`,
        `cannot read the topic list: ${topics.error.message}`,
      ),
      todo: t(
        "분류 아래 주제, 주제마다 메인 문서 경로 하나로 고친다",
        "use category → topic → main document path",
      ),
    });
  }
  for (const d of ctx.docs) {
    if (d.excluded) continue;
    // 기록 폴더 안 문서는 머리말이 없어도 role: record로 본다(기록에 머리말을 붙이는 것도 기록을 고치는 일이다).
    // 머리말이 있으면 적힌 값만 검사하고, role·topic이 빠진 것은 묻지 않는다
    const inRecords = matchAny(d.file, ctx.config.records);
    if (inRecords && !d.header.present) continue;
    const add = (kind: string, key: string, what: string, todo: string) =>
      out.push({ kind, file: d.file, line: lineOf(d, key), what, todo });
    if (!d.header.present) {
      add(
        "missing",
        "",
        t("머리말(role·topic)이 없음", "no header (role, topic)"),
        t(
          "맨 위에 `---` 블록으로 role과 topic을 적는다(stale explain header)",
          "add a `---` block with role and topic at the top (stale explain header)",
        ),
      );
      continue;
    }
    if (d.header.error) {
      add(
        "yaml",
        "",
        t(`머리말을 읽을 수 없음: ${d.header.error}`, `cannot read the header: ${d.header.error}`),
        t("YAML 문법을 고친다", "fix the YAML"),
      );
      continue;
    }
    const r = role(d);
    if ((r || !inRecords) && !(ROLES as readonly string[]).includes(r ?? "")) {
      add(
        "role",
        "role",
        r ? t(`없는 역할 role: ${r}`, `unknown role: ${r}`) : t("역할(role)이 없음", "no role"),
        t(`${ROLES.join(" | ")} 중 하나를 적는다`, `use one of ${ROLES.join(" | ")}`),
      );
    }
    const tp = topic(d);
    if (!tp && inRecords) {
      // 기록은 주제가 없어도 된다
    } else if (!tp) {
      add(
        "topic",
        "topic",
        t("주제(topic)가 없음", "no topic"),
        t(
          "`<분류>/<주제>`로 topics.yml에 있는 주제를 적는다",
          "add a topic from topics.yml as `<category>/<topic>`",
        ),
      );
    } else if (!TOPIC_FORMAT.test(tp)) {
      add(
        "topic",
        "topic",
        t(`주제 모양이 틀림: ${tp}`, `bad topic: ${tp}`),
        t("`<분류>/<주제>` 두 단계로 적는다", "use two levels: `<category>/<topic>`"),
      );
    } else if (topics && !topics.error && !topics.topics.has(tp)) {
      add(
        "topic",
        "topic",
        t(`topics.yml에 없는 주제: ${tp}`, `topic not in topics.yml: ${tp}`),
        t(
          "있는 주제를 고르거나, 새 주제면 topics.yml에 메인 문서와 함께 더한다",
          "pick an existing topic, or add it to topics.yml with its main document",
        ),
      );
    }
    const status = str(d.header.data.status);
    if (r === "plan" && !(PLAN_STATUSES as readonly string[]).includes(status ?? "")) {
      add(
        "status",
        status ? "status" : "role",
        status
          ? t(`계획 상태가 틀림: ${status}`, `bad plan status: ${status}`)
          : t("계획 문서에 상태(status)가 없음", "plan without status"),
        t(`status: ${PLAN_STATUSES.join(" | ")}`, `status: ${PLAN_STATUSES.join(" | ")}`),
      );
    } else if (r && r !== "plan" && status !== undefined) {
      add(
        "status",
        "status",
        t("status는 계획(role: plan)에만 쓴다", "status is only for plans (role: plan)"),
        t("status 줄을 지우거나 role을 고친다", "remove status or fix the role"),
      );
    }
    if (d.header.data.covers !== undefined && !covers(d)) {
      add(
        "covers",
        "covers",
        t("covers는 경로 목록이어야 함", "covers must be a list of paths"),
        t("covers: [src/a.ts, src/b/]", "covers: [src/a.ts, src/b/]"),
      );
    }
  }
  return out;
};

export const finishedDoc: Rule = (ctx) => {
  const { t, config } = ctx;
  const records = config.records;
  const where =
    records.length > 0 ? records.join(", ") : t(".stale.yml의 records", "records in .stale.yml");
  const out: Raw[] = [];
  for (const d of ctx.docs.filter(valid)) {
    if (matchAny(d.file, records)) continue;
    const r = role(d);
    const status = str(d.header.data.status);
    if (r === "plan" && (status === "done" || status === "dropped")) {
      out.push({
        kind: "plan",
        file: d.file,
        line: lineOf(d, "status"),
        what: t(
          `끝난 계획(status: ${status})이 현행 자리에 있음`,
          `finished plan (status: ${status}) left among current docs`,
        ),
        todo: t(
          `남길 결과만 줄여 기록 폴더(${where})로 옮기거나 지운다`,
          `move a short summary to the records folder (${where}) or delete it`,
        ),
      });
    } else if (r === "record") {
      out.push({
        kind: "record",
        file: d.file,
        line: lineOf(d, "role"),
        what: t("기록 문서가 기록 폴더 밖에 있음", "record outside the records folder"),
        todo: t(
          `기록 폴더(${where})로 옮기거나, 지금도 맞는 내용이면 role: current`,
          `move it to the records folder (${where}), or use role: current if it is still true`,
        ),
      });
    }
  }
  return out;
};

export const oneMain: Rule = (ctx) => {
  const { t, topics, snap } = ctx;
  if (!topics || topics.error) return [];
  const out: Raw[] = [];
  const byTopic = new Map<string, Doc[]>();
  for (const d of ctx.docs.filter(valid)) {
    const tp = topic(d);
    // 기록 폴더 안은 현행이 아니다
    if (role(d) !== "current" || !tp || matchAny(d.file, ctx.config.records)) continue;
    byTopic.set(tp, [...(byTopic.get(tp) ?? []), d]);
  }
  for (const tp of topics.topics.values()) {
    const current = byTopic.get(tp.id) ?? [];
    if (tp.main && !snap.exists(tp.main)) {
      out.push({
        kind: `missing:${tp.id}`,
        file: topics.path,
        line: tp.line,
        what: t(
          `주제 ${tp.id}의 메인 문서 ${josa(tp.main, "이/가")} 없음`,
          `main document ${tp.main} of topic ${tp.id} does not exist`,
        ),
        todo: t("경로를 고치거나 문서를 만든다", "fix the path or create the document"),
      });
    }
    const main = tp.main ? ctx.docs.find((d) => d.file === tp.main) : undefined;
    if (main && valid(main) && (topic(main) !== tp.id || role(main) !== "current")) {
      out.push({
        kind: "main-header",
        file: main.file,
        line: lineOf(main, topic(main) !== tp.id ? "topic" : "role"),
        what: t(
          `주제 ${tp.id}의 메인 문서인데 머리말이 role: ${role(main)}, topic: ${topic(main)}`,
          `main document of ${tp.id} but its header says role: ${role(main)}, topic: ${topic(main)}`,
        ),
        todo: t(
          `머리말을 role: current, topic: ${josa(tp.id, "으로/로")} 고치거나 topics.yml의 메인을 고친다`,
          `set role: current, topic: ${tp.id}, or change the main in topics.yml`,
        ),
      });
    }
    const mainPath = tp.main && snap.exists(tp.main) ? tp.main : undefined;
    const others = current.filter((d) => d.file !== tp.main);
    if (mainPath ? others.length === 0 : current.length < 2) continue;
    for (const d of others) {
      out.push({
        kind: tp.id,
        file: d.file,
        line: lineOf(d, "topic"),
        what: mainPath
          ? t(
              `주제 ${tp.id}의 현행 문서가 이미 있음(${mainPath})`,
              `topic ${tp.id} already has a current document (${mainPath})`,
            )
          : t(
              `주제 ${tp.id}에 현행 문서가 여럿이고 메인이 없음`,
              `topic ${tp.id} has several current documents and no main`,
            ),
        todo: mainPath
          ? t(
              "메인 문서에 합치고 여기서는 링크만 둔다(나눠 둘 이유가 있으면 stale-ignore)",
              "merge into the main document and link to it (or stale-ignore with a reason)",
            )
          : t(
              "하나를 topics.yml에 메인으로 정하고 나머지는 합친다",
              "choose one as main in topics.yml and merge the rest",
            ),
      });
    }
  }
  return out;
};

export const staleResult: Rule = (ctx) => {
  const { t, snap } = ctx;
  const out: Raw[] = [];
  for (const d of ctx.docs.filter(valid)) {
    const cov = covers(d);
    const base = baseOf(d);
    if (role(d) !== "record" && cov === undefined && base === undefined) continue;
    if (!base) {
      out.push({
        kind: "no-base",
        file: d.file,
        line: lineOf(d, "role"),
        what: t("결과 문서에 기준 커밋(base)이 없음", "result document without a base commit"),
        todo: t(
          "결과를 잰 커밋을 base에 적는다(그때 기준임을 알 수 있게)",
          "write the commit the result was measured at as base",
        ),
      });
      continue;
    }
    for (const p of cov ?? []) {
      if (snap.exists(p)) continue;
      out.push({
        kind: `covers-missing:${p}`,
        file: d.file,
        line: lineOf(d, "covers"),
        what: t(`covers의 ${josa(p, "이/가")} 없음`, `${p} in covers does not exist`),
        todo: t(
          "경로를 고치거나, 코드가 없어졌으면 결과도 지금 사실이 아님을 적는다",
          "fix the path, or note that the result no longer applies",
        ),
      });
    }
    const paths = (cov ?? []).filter((p) => snap.exists(p));
    const changed = snap.changedSince(base, paths);
    if (changed === undefined) {
      out.push({
        kind: "bad-base",
        file: d.file,
        line: lineOf(d, "base"),
        what: t(`기준 커밋 ${josa(base, "을/를")} 찾을 수 없음`, `base commit ${base} not found`),
        todo: t(
          "커밋 해시를 고친다(CI라면 fetch-depth: 0으로 이력을 받는다)",
          "fix the commit (in CI fetch full history: fetch-depth: 0)",
        ),
      });
      continue;
    }
    if (paths.length === 0 || changed.length === 0) continue;
    const more =
      changed.length > 1 ? t(` 외 ${changed.length - 1}`, ` +${changed.length - 1}`) : "";
    out.push({
      kind: "changed",
      file: d.file,
      line: lineOf(d, "base"),
      related: changed,
      what: t(
        `결과가 다룬 코드가 base 뒤에 바뀜(${changed[0]}${more})`,
        `code covered by this result changed after base (${changed[0]}${more})`,
      ),
      todo: t(
        "다시 재서 결과와 base를 고치거나, 결과가 그대로면 base만 올린다",
        "re-measure and update the result and base, or bump base if it still holds",
      ),
    });
  }
  return out;
};
