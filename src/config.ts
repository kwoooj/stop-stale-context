// 설정 파일 `.stale.yml`. 없으면 기본값으로 돈다. 상태를 적는 파일이 아니라 사람이 고치는 설정이다.
import { parse } from "yaml";

export type Severity = "fail" | "warn";
export type Lang = "ko" | "en";

export const RULE_NAMES = [
  "header",
  "finished-doc",
  "one-main",
  "stale-result",
  "leftover-value",
  "ignore-reason",
  "dead-option",
] as const;
export type RuleName = (typeof RULE_NAMES)[number];

export const DEFAULT_SEVERITY: Record<RuleName, Severity> = {
  header: "fail",
  "finished-doc": "fail",
  "one-main": "warn",
  "stale-result": "warn",
  "leftover-value": "warn",
  "ignore-reason": "fail",
  "dead-option": "warn",
};

export interface Config {
  lang: Lang;
  /** 시험 모드: 알리기만 하고 아무것도 막지 않는다 */
  trial: boolean;
  /** 아예 보지 않는 경로(예시 데이터, 만들어진 파일) */
  ignore: string[];
  /** 머리말 규칙에서 빼는 문서(진입점·지시 파일처럼 자리가 정해진 파일) */
  docsExclude: string[];
  /** 기록 폴더. 끝난 계획과 기록 문서가 가는 곳 */
  records: string[];
  /** 실험 스크립트 경로. 여기서만 켜는 옵션은 dead-option */
  experiments: string[];
  /** 앱 설정 파일(dead-option이 "읽는 코드가 없는 값"을 찾는 곳) */
  configFiles: string[];
  /** 에이전트가 읽는 지시 파일(init이 찾아 적는다) */
  agentFiles: string[];
  topics: string;
  baseline: string;
  rules: Partial<Record<RuleName, Severity | "off">>;
}

export const CONFIG_FILE = ".stale.yml";

export const DEFAULT_CONFIG: Config = {
  lang: "ko",
  trial: false,
  ignore: ["node_modules/", "dist/", "build/", "vendor/", ".venv/"],
  docsExclude: [
    "README.md",
    "README.*.md", // 번역본(README.ko.md 등)
    "CHANGELOG.md",
    "LICENSE.md",
    "CONTRIBUTING.md",
    "CODE_OF_CONDUCT.md",
    "SECURITY.md",
    "AGENTS.md",
    "CLAUDE.md",
    "GEMINI.md",
    "DESIGN.md",
    "SKILL.md",
    ".github/",
    ".gitlab/",
    ".claude/",
    ".cursor/",
    ".agents/",
    "skills/",
  ],
  records: ["docs/records/"],
  experiments: ["experiments/", "scripts/experiments/", "bench/", "benchmarks/"],
  configFiles: [
    "config.json",
    "config.yml",
    "config.yaml",
    "settings.json",
    "settings.yml",
    "settings.yaml",
    "config/**/*.json",
    "config/**/*.yml",
    "config/**/*.yaml",
    ".env.example",
  ],
  agentFiles: [],
  topics: "topics.yml",
  baseline: ".stale-baseline.json",
  rules: {},
};

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined;

/** 설정 글을 읽는다. 목록 값은 기본값에 더한다(`ignore`, `docsExclude`) 또는 바꾼다(나머지) */
export function parseConfig(text: string | undefined): Config {
  if (!text) return { ...DEFAULT_CONFIG };
  const raw = (parse(text) ?? {}) as Record<string, unknown>;
  const c: Config = { ...DEFAULT_CONFIG, rules: {} };
  if (raw.lang === "en" || raw.lang === "ko") c.lang = raw.lang;
  if (typeof raw.trial === "boolean") c.trial = raw.trial;
  c.ignore = [...DEFAULT_CONFIG.ignore, ...(strings(raw.ignore) ?? [])];
  c.docsExclude = [...DEFAULT_CONFIG.docsExclude, ...(strings(raw.docsExclude) ?? [])];
  c.records = strings(raw.records) ?? c.records;
  c.experiments = strings(raw.experiments) ?? c.experiments;
  c.configFiles = strings(raw.configFiles) ?? c.configFiles;
  c.agentFiles = strings(raw.agentFiles) ?? c.agentFiles;
  if (typeof raw.topics === "string") c.topics = raw.topics;
  if (typeof raw.baseline === "string") c.baseline = raw.baseline;
  const rules = raw.rules as Record<string, unknown> | undefined;
  for (const [name, sev] of Object.entries(rules ?? {})) {
    if (!(RULE_NAMES as readonly string[]).includes(name)) continue;
    if (sev === "fail" || sev === "warn" || sev === "off") c.rules[name as RuleName] = sev;
  }
  return c;
}

export const severityOf = (c: Config, rule: RuleName): Severity | "off" =>
  c.rules[rule] ?? DEFAULT_SEVERITY[rule];
