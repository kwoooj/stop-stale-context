// `stale explain <규칙>`: 무엇을 막나, 걸리는 예, 고치는 법, 기본 세기
import { DEFAULT_SEVERITY, type Lang, RULE_NAMES, type RuleName } from "./config.js";

interface Text {
  what: string;
  example: string;
  fix: string;
}

const KO: Record<RuleName, Text> = {
  header: {
    what: "역할을 모르는 문서. 에이전트가 계획·기록을 현행으로 믿는 출발점이다.",
    example:
      "맨 위에 role·topic이 없는 MD, role: draft처럼 없는 값, topics.yml에 없는 주제, status 없는 계획",
    fix: [
      "문서 맨 위에 머리말을 붙인다:",
      "  ---",
      "  role: current | plan | record | compare | view",
      "  topic: <분류>/<주제>       # topics.yml에 있는 것",
      "  status: active | done | dropped   # plan만",
      "  base: <커밋>               # 기록·결과 문서만",
      "  covers: [src/a.ts]         # 결과가 다루는 코드(선택)",
      "  ---",
      "README·AGENTS.md 같은 진입점은 빼고 본다(.stale.yml docsExclude).",
      "기록 폴더(.stale.yml records, 예: [docs/log/, docs/review/]) 안 문서는 머리말이 없어도 된다. role: record로 보고 topic도 묻지 않는다. 머리말이 있으면 적힌 값(base 등)은 그대로 읽는다.",
    ].join("\n"),
  },
  "finished-doc": {
    what: "끝난 계획·기록이 현행 자리에 남는 것(MD 찌꺼기).",
    example: "status: done인 계획이 docs/plans/에 그대로, role: record 문서가 기록 폴더 밖",
    fix: "남길 결과만 줄여 기록 폴더(.stale.yml records)로 옮기거나 지운다. 지금도 맞는 내용이면 role: current로 바꾼다.",
  },
  "one-main": {
    what: "같은 주제를 여러 문서가 다시 적는 것. 주제마다 현행 문서는 topics.yml의 메인 하나다.",
    example: "주제 operations/ci에 현행 문서가 둘, 이미 메인이 있는 주제로 새 현행 문서를 만듦",
    fix: "메인 문서에 합치고 다른 곳에는 링크만 둔다. 나눠 둘 이유가 있으면 topic 줄 위에 `# stale-ignore one-main: 이유`.",
  },
  "stale-result": {
    what: "옛 측정·판정 결과를 지금 사실로 믿는 것.",
    example:
      "결과 문서에 base(기준 커밋)가 없음, covers의 코드가 base 뒤에 바뀜, base 커밋을 찾을 수 없음",
    fix: "다시 재서 결과와 base를 고친다. 결과가 그대로면 base만 올린다. CI에서는 fetch-depth: 0으로 이력을 받는다.",
  },
  "leftover-value": {
    what: "값을 바꿨는데 다른 문서·주석·설정에 옛 값이 남는 것. 이번 변경(커밋·PR)에서만 본다.",
    example:
      'SEARCH_TIMEOUT_SECONDS를 10에서 30으로 바꿨는데 README에 "search timeout 10s"가 남음, 문서에서 바꾼 경로·문장이 다른 문서에 남음',
    fix: "같은 사실이면 같은 변경에서 고친다. 글자만 같고 뜻이 다르면 그 줄 위에 `stale-ignore leftover-value: 이유`. 기록 문서와 변경 이력 줄은 보지 않는다. 한계: 이름이 같은 줄에 없으면(예: 한국어로만 쓴 '타임아웃 10초') 코드 값 변경과 잇지 못한다.",
  },
  "ignore-reason": {
    what: "예외를 몰래 늘리는 것.",
    example:
      "`stale-ignore one-main`에 이유가 없음, 없는 규칙 이름, 더 이상 걸리지 않는 예외가 남음",
    fix: "`stale-ignore <규칙>: 이유`로 그 줄이나 바로 위 줄에 적는다(파일 전체는 stale-ignore-file). 마크다운은 <!-- -->, 코드는 주석 안에. 걸리는 것이 없어진 예외는 지운다.",
  },
  "dead-option": {
    what: '"이거 켜진 거야?" — 정의만 있고 켜는 곳이 없는 옵션, 테스트·실험에서만 켜는 옵션, 설정에 적혔는데 코드가 안 읽는 값(TS·Python).',
    example:
      "strictMode?: boolean을 켜는 곳이 테스트뿐, ENABLE_RERANK = false 상수, config/app.json의 retryLimit을 읽는 코드가 없음",
    fix: [
      "기본으로 켜거나, 쓰지 않으면 지운다. 배포 환경에서 켜는 것이라면 정의 줄 위에 `// stale-ignore dead-option: 어디서 켜는지`. 실험 경로는 .stale.yml experiments.",
      "옵션으로 보는 것: ① 이름이 Options·Opts·Config·Settings·Flags·Features·Toggles·Params·Args·Prefs 따위로 끝나는 interface·type·class의 선택 불 칸(`name?: boolean`, Python `name: bool = False`) ② 함수 인자 `def f(name=False)` ③ `const NAME = false`·`NAME = False` 상수.",
      "보지 않는 것: 일반 데이터 타입의 불 칸(UsageSignals 같은 이름), 읽는 곳이 `name !== false`·`name ?? true`·`getattr(o, \"name\", True)` 꼴이거나 정의 근처에 '기본 켬'·`@default true`가 적힌 칸(값이 없으면 켜지는 옵션), 설정 파일의 `$schema` 같은 `$` 키, 점 폴더(.claude/, .vscode/)의 도구 설정.",
    ].join("\n"),
  },
};

const EN: Record<RuleName, Text> = {
  header: {
    what: "A document whose role is unknown: where agents start trusting plans and records as current.",
    example:
      "an MD without role/topic, an unknown role, a topic missing from topics.yml, a plan without status",
    fix: [
      "Add a header at the top:",
      "  ---",
      "  role: current | plan | record | compare | view",
      "  topic: <category>/<topic>   # from topics.yml",
      "  status: active | done | dropped   # plans only",
      "  base: <commit>              # records and results only",
      "  covers: [src/a.ts]          # code the result is about (optional)",
      "  ---",
      "Entry files like README and AGENTS.md are skipped (.stale.yml docsExclude).",
      "Docs inside the records folders (.stale.yml records, e.g. [docs/log/, docs/review/]) need no header: they count as role: record and need no topic. A header there is still read (base, etc.).",
    ].join("\n"),
  },
  "finished-doc": {
    what: "Finished plans and records left among current documents.",
    example:
      "a plan with status: done still in docs/plans/, a role: record doc outside the records folder",
    fix: "Move a short summary to the records folder (.stale.yml records) or delete it. If it is still true, make it role: current.",
  },
  "one-main": {
    what: "The same topic written again in several documents. Each topic has one current main in topics.yml.",
    example:
      "two current docs for operations/ci, a new current doc for a topic that already has a main",
    fix: "Merge into the main document and link to it. If there is a reason to keep it apart, add `# stale-ignore one-main: reason` above the topic line.",
  },
  "stale-result": {
    what: "Old measurements and verdicts read as current facts.",
    example: "a result without base, covered code changed after base, base commit not found",
    fix: "Re-measure and update the result and base, or bump base if it still holds. In CI fetch full history (fetch-depth: 0).",
  },
  "leftover-value": {
    what: "A value was changed but the old value is still written elsewhere. Only checked for the current change.",
    example: 'SEARCH_TIMEOUT_SECONDS went 10 → 30 but README still says "search timeout 10s"',
    fix: "Fix it in the same change if it is the same fact; otherwise `stale-ignore leftover-value: reason` above the line. Records and changelog lines are skipped. Limit: code values are linked only when the name or its words are on the same line.",
  },
  "ignore-reason": {
    what: "Exceptions that grow silently.",
    example:
      "`stale-ignore one-main` without a reason, an unknown rule, an exception that no longer matches",
    fix: "Write `stale-ignore <rule>: reason` on or above the line (whole file: stale-ignore-file), inside <!-- --> in Markdown or a comment in code. Remove exceptions that match nothing.",
  },
  "dead-option": {
    what: '"Is this even on?" Options defined but never turned on, turned on only in tests or experiments, and config values no code reads (TS, Python).',
    example:
      "strictMode?: boolean only set in tests, const ENABLE_RERANK = false, retryLimit in config/app.json never read",
    fix: [
      "Turn it on by default or delete it. If deployment turns it on, add `// stale-ignore dead-option: where` above the definition. Experiment paths: .stale.yml experiments.",
      "Counted as options: (1) optional boolean fields (`name?: boolean`, Python `name: bool = False`) of an interface, type or class whose name ends in Options, Opts, Config, Settings, Flags, Features, Toggles, Params, Args or Prefs; (2) function arguments `def f(name=False)`; (3) `const NAME = false` / `NAME = False` constants.",
      'Not counted: boolean fields of plain data types, fields read as `name !== false`, `name ?? true` or `getattr(o, "name", True)` or marked `@default true` (on unless set), `$` keys such as `$schema`, and tool settings in dot folders (.claude/, .vscode/).',
    ].join("\n"),
  },
};

export function explain(rule: string | undefined, lang: Lang): string | undefined {
  const texts = lang === "en" ? EN : KO;
  const t = (ko: string, en: string) => (lang === "en" ? en : ko);
  if (!rule) {
    return [
      t("규칙(stale explain <규칙>):", "rules (stale explain <rule>):"),
      ...RULE_NAMES.map(
        (r) => `  ${r.padEnd(15)} ${DEFAULT_SEVERITY[r].padEnd(5)} ${texts[r].what}`,
      ),
    ].join("\n");
  }
  if (!(RULE_NAMES as readonly string[]).includes(rule)) return undefined;
  const x = texts[rule as RuleName];
  return [
    `${rule} (${t("기본", "default")}: ${DEFAULT_SEVERITY[rule as RuleName]})`,
    "",
    `${t("무엇을 막나", "What it stops")}: ${x.what}`,
    `${t("걸리는 예", "Examples")}: ${x.example}`,
    `${t("고치는 법", "How to fix")}: ${x.fix}`,
  ].join("\n");
}
