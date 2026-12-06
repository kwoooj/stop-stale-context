// stale init: 설정·주제 목록 초안·커밋 훅·CI 작업을 깔고, 머리말 양식과 AGENTS.md에 넣을 몇 줄을 보여 준다.
// 있는 파일은 덮어쓰지 않는다. C1(주석 처리한 코드)·C3(안 쓰는 코드)는 기존 도구(Ruff ERA001, vulture, knip)를 CI에 켜 주기만 한다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG_FILE, DEFAULT_CONFIG, type Lang } from "./config.js";
import type { Git } from "./git.js";
import { matchAny } from "./glob.js";

export interface InitOptions {
  trial?: boolean;
  /** github | gitlab | both | none. 없으면 원격 주소와 폴더로 고른다 */
  ci?: string;
  /** 커밋 훅이 부를 명령(기본: 이 도구를 지금 실행한 node와 파일) */
  hookCommand?: string;
  lang?: Lang;
}

export const HOOK_MARK = "# stop-stale-context";
const PACKAGE = "stop-stale-context";
const RUN = `npx --yes -p ${PACKAGE} stale`;

// 고정한 버전(태그는 바뀔 수 있어 커밋으로)
const CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1";
const SETUP_NODE = "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0";

const RECORD_CANDIDATES = [
  "docs/records/",
  "docs/log/",
  "docs/logs/",
  "docs/archive/",
  "docs/history/",
  "docs/adr/",
  "docs/decisions/",
  "records/",
  "archive/",
];
const AGENT_FILES = [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "DESIGN.md",
  ".cursorrules",
  ".windsurfrules",
  ".github/copilot-instructions.md",
  ".cursor/",
  ".claude/",
  ".agents/",
  "skills/",
  "SKILL.md",
];
const NOT_AREA = new Set([
  "test",
  "tests",
  "__tests__",
  "docs",
  "scripts",
  "node_modules",
  "dist",
  "build",
  "fixtures",
  "examples",
  "experiments",
]);

interface Project {
  files: string[];
  ts: boolean;
  py: boolean;
  remote: string;
  branch: string;
}

function detect(git: Git): Project {
  const files = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
    .split("\0")
    .filter((f) => f && !matchAny(f, DEFAULT_CONFIG.ignore));
  const has = (re: RegExp) => files.some((f) => re.test(f));
  let remote = "";
  try {
    remote = git(["remote", "get-url", "origin"]).trim();
  } catch {
    // 원격 없음
  }
  let branch = "main";
  try {
    branch = git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])
      .trim()
      .replace(/^origin\//, "");
  } catch {
    try {
      const cur = git(["symbolic-ref", "--short", "HEAD"]).trim();
      if (cur === "master") branch = cur;
    } catch {
      // 분리된 HEAD
    }
  }
  return {
    files,
    ts: has(/(?:^|\/)(?:package\.json|tsconfig\.json)$|\.[cm]?tsx?$/),
    py: has(/(?:^|\/)(?:pyproject\.toml|requirements[\w.-]*\.txt|setup\.py)$|\.py$/),
    remote,
    branch,
  };
}

/** 제품 영역: src/·packages/·apps/·services/ 아래 폴더, 뿌리의 Python 패키지 */
function areas(files: string[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    const parts = f.split("/");
    if (parts.length >= 3 && ["src", "packages", "apps", "services"].includes(parts[0] ?? "")) {
      out.add(`${parts[0]}/${parts[1]}`);
    }
    if (parts.length === 2 && parts[1] === "__init__.py") out.add(parts[0] ?? "");
  }
  return [...out].filter((a) => a && !NOT_AREA.has(a.split("/").pop() ?? "")).sort();
}

function topicsDraft(p: Project, lang: Lang): string {
  const t = (ko: string, en: string) => (lang === "en" ? en : ko);
  const exists = (f: string) => p.files.includes(f);
  const main = (f: string) => (exists(f) ? ` ${f}` : "");
  const lines = [
    t(
      "# 주제 목록: 분류 아래 주제, 주제마다 메인(현행) 문서 하나. 문서 머리말의 topic은 여기 있는 `분류/주제`다.",
      "# Topics: category → topic → one main (current) document. A doc header's topic is a `category/topic` from here.",
    ),
    t(
      "# 같은 주제는 메인 문서에 적고 다른 곳에는 링크만 둔다. 메인이 아직 없으면 비워 둔다. 이름은 바꿔도 된다.",
      "# Write a topic in its main document and link to it elsewhere. Leave the main empty until it exists. Rename freely.",
    ),
    "architecture:",
    "  overview:",
    "operations:",
    "  ci:",
    "  deploy:",
    "conventions:",
    `  code:${main("CONTRIBUTING.md")}`,
    "getting-started:",
    `  setup:${main("README.md")}`,
  ];
  for (const a of areas(p.files)) {
    lines.push(`${a.split("/").pop()}:`, `  overview:${main(`${a}/README.md`)}`);
  }
  return `${lines.join("\n")}\n`;
}

function configDraft(p: Project, opts: InitOptions, agentFiles: string[]): string {
  const lang = opts.lang ?? "ko";
  const t = (ko: string, en: string) => (lang === "en" ? en : ko);
  const records = RECORD_CANDIDATES.filter((d) => p.files.some((f) => f.startsWith(d)));
  const list = (xs: string[]) => `[${xs.join(", ")}]`;
  return [
    t(
      "# stop-stale-context 설정. 규칙 설명: stale explain <규칙>",
      "# stop-stale-context settings. Rule help: stale explain <rule>",
    ),
    `lang: ${lang}`,
    t(
      "# true면 알리기만 하고 커밋·머지를 막지 않는다. 숫자를 보고 false로 바꾼다",
      "# true: report only, never block commits or merges. Switch to false when ready",
    ),
    `trial: ${opts.trial ? "true" : "false"}`,
    t(
      "# 기록 폴더: 끝난 계획과 기록 문서가 가는 곳",
      "# records: where finished plans and records go",
    ),
    `records: ${list(records.length > 0 ? records : ["docs/records/"])}`,
    t(
      "# 실험 스크립트: 여기서만 켜는 옵션은 dead-option",
      "# experiments: options only turned on here are dead",
    ),
    `experiments: ${list(DEFAULT_CONFIG.experiments)}`,
    t(
      "# 아예 보지 않을 경로(예시 데이터, 만들어진 파일)",
      "# paths never checked (sample data, generated files)",
    ),
    "ignore: []",
    t("# 에이전트가 읽는 지시 파일", "# instruction files agents read"),
    `agentFiles: ${list(agentFiles)}`,
    "# rules:",
    t("#   one-main: warn   # fail | warn | off", "#   one-main: warn   # fail | warn | off"),
    "",
  ].join("\n");
}

function githubWorkflow(p: Project): string {
  const lines = [
    "name: stale",
    "",
    "on:",
    "  pull_request:",
    "  push:",
    `    branches: [${p.branch}]`,
    "",
    "permissions:",
    "  contents: read",
    "",
    "jobs:",
    "  stale:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    `      - uses: ${CHECKOUT}`,
    "        with:",
    "          fetch-depth: 0",
    `      - uses: ${SETUP_NODE}`,
    "        with:",
    "          node-version: 24",
    "      # PR: 최신 기준 브랜치에 합친 상태(pull_request 기본 checkout)에서 이 PR이 만든 문제만 막는다",
    "      - if: github.event_name == 'pull_request'",
    `        run: ${RUN} check --base "origin/\${{ github.base_ref }}"`,
    "      # 머지 뒤 기준 브랜치: 보여 주기만 한다",
    "      - if: github.event_name == 'push'",
    `        run: ${RUN} check --trial`,
  ];
  if (p.ts || p.py) {
    lines.push(
      "",
      "  # 주석 처리한 코드(C1)·안 쓰는 코드(C3): 기존 도구. 첫 판은 보여 주기만 한다",
      "  existing-tools:",
      "    runs-on: ubuntu-latest",
      "    continue-on-error: true",
      "    steps:",
      `      - uses: ${CHECKOUT}`,
    );
    if (p.ts) {
      lines.push(
        `      - uses: ${SETUP_NODE}`,
        "        with:",
        "          node-version: 24",
        "      - run: npx --yes knip",
      );
    }
    if (p.py) {
      lines.push(
        "      - run: pipx run ruff check --select ERA001 .",
        "      - run: pipx run vulture . --min-confidence 80",
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

function gitlabJobs(p: Project): string {
  const lines = [
    "# stop-stale-context. .gitlab-ci.yml에 넣는다 / add to .gitlab-ci.yml:",
    "#   include:",
    "#     - local: .gitlab/stale.gitlab-ci.yml",
    "",
    "stale:",
    "  image: node:24",
    "  variables:",
    '    GIT_DEPTH: "0"',
    "  rules:",
    '    - if: $CI_PIPELINE_SOURCE == "merge_request_event"',
    "  script:",
    "    # 최신 대상 브랜치에 합친 상태에서 이 MR이 만든 문제만 막는다",
    '    - git fetch origin "$CI_MERGE_REQUEST_TARGET_BRANCH_NAME"',
    "    - git -c user.name=stale -c user.email=stale@localhost merge --no-edit FETCH_HEAD",
    `    - ${RUN} check --base FETCH_HEAD`,
    "",
    "stale-main:",
    "  image: node:24",
    "  variables:",
    '    GIT_DEPTH: "0"',
    "  rules:",
    "    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH",
    "  script:",
    `    - ${RUN} check --trial`,
  ];
  if (p.py) {
    lines.push(
      "",
      "existing-tools-python:",
      "  image: python:3.12",
      "  allow_failure: true",
      "  rules:",
      '    - if: $CI_PIPELINE_SOURCE == "merge_request_event"',
      "  script:",
      "    - pip install ruff vulture",
      "    - ruff check --select ERA001 .",
      "    - vulture . --min-confidence 80",
    );
  }
  if (p.ts) {
    lines.push(
      "",
      "existing-tools-node:",
      "  image: node:24",
      "  allow_failure: true",
      "  rules:",
      '    - if: $CI_PIPELINE_SOURCE == "merge_request_event"',
      "  script:",
      "    - npx --yes knip",
    );
  }
  return `${lines.join("\n")}\n`;
}

/** 지금 이 도구를 실행한 node와 파일. 커밋 훅이 부른다 */
function defaultHookCommand(root: string): string {
  const pkg = path.join(root, "package.json");
  if (existsSync(pkg) && readFileSync(pkg, "utf8").includes(`"${PACKAGE}"`)) {
    return "npx --no-install stale";
  }
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "bin.js");
  const slash = (p: string) => p.replaceAll("\\", "/");
  return `"${slash(process.execPath)}" "${slash(bin)}"`;
}

export function hookScript(command: string): string {
  return [
    "#!/bin/sh",
    `${HOOK_MARK}: 이 커밋이 고친 파일의 문제를 커밋 전에 막는다 / blocks problems in the files of this commit`,
    `${command} check --staged`,
    "",
  ].join("\n");
}

export function init(git: Git, opts: InitOptions = {}): number {
  const root = git.cwd;
  const lang = opts.lang ?? "ko";
  const t = (ko: string, en: string) => (lang === "en" ? en : ko);
  const p = detect(git);
  const made: string[] = [];
  const kept: string[] = [];
  const notes: string[] = [];
  const write = (rel: string, text: string, mode?: number) => {
    const full = path.join(root, rel);
    if (existsSync(full)) {
      kept.push(rel);
      return false;
    }
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text, mode ? { mode } : {});
    made.push(rel);
    return true;
  };

  const agentFiles = AGENT_FILES.filter((a) =>
    a.endsWith("/") ? p.files.some((f) => f.startsWith(a)) : p.files.some((f) => matchAny(f, [a])),
  );
  write(CONFIG_FILE, configDraft(p, { ...opts, lang }, agentFiles));
  write(DEFAULT_CONFIG.topics, topicsDraft(p, lang));

  // 커밋 훅
  const hooksRel = git(["rev-parse", "--git-path", "hooks"]).trim();
  const hooksDir = path.resolve(root, hooksRel);
  const hookFile = path.join(hooksDir, "pre-commit");
  const command = opts.hookCommand ?? defaultHookCommand(root);
  const inTree = !path.relative(root, hooksDir).startsWith("..") && !hooksRel.startsWith(".git");
  if (existsSync(hookFile) && !readFileSync(hookFile, "utf8").includes(HOOK_MARK)) {
    notes.push(
      t(
        `커밋 훅 ${hookFile}에 다른 훅이 있어 그대로 둔다. 거기에 한 줄을 더한다: ${command} check --staged`,
        `${hookFile} already has another hook; add this line to it: ${command} check --staged`,
      ),
    );
  } else if (inTree) {
    notes.push(
      t(
        `커밋 훅 폴더(${hooksRel})를 팀이 관리한다. pre-commit에 한 줄을 더한다: ${command} check --staged`,
        `the hooks folder (${hooksRel}) is managed by the team; add to pre-commit: ${command} check --staged`,
      ),
    );
  } else if (!existsSync(hookFile)) {
    mkdirSync(hooksDir, { recursive: true });
    writeFileSync(hookFile, hookScript(command), { mode: 0o755 });
    made.push(path.relative(root, hookFile).replaceAll("\\", "/"));
  } else kept.push(path.relative(root, hookFile).replaceAll("\\", "/"));

  // CI
  const ci =
    opts.ci ??
    (/gitlab/i.test(p.remote)
      ? "gitlab"
      : /github/i.test(p.remote)
        ? "github"
        : existsSync(path.join(root, ".gitlab-ci.yml"))
          ? "gitlab"
          : "both");
  if (ci === "github" || ci === "both") write(".github/workflows/stale.yml", githubWorkflow(p));
  if (ci === "gitlab" || ci === "both") {
    write(".gitlab/stale.gitlab-ci.yml", gitlabJobs(p));
    const include = "include:\n  - local: .gitlab/stale.gitlab-ci.yml\n";
    if (ci !== "gitlab" || !write(".gitlab-ci.yml", include)) {
      notes.push(
        t(
          ".gitlab-ci.yml이 있어 그대로 둔다. 거기에 넣는다: include: [{ local: .gitlab/stale.gitlab-ci.yml }]",
          ".gitlab-ci.yml exists; add: include: [{ local: .gitlab/stale.gitlab-ci.yml }]",
        ),
      );
    }
  }

  const out: string[] = [];
  out.push(t("stale init", "stale init"), "");
  for (const f of made) out.push(`  + ${f}`);
  for (const f of kept) out.push(`  = ${f} ${t("(있음, 그대로 둠)", "(exists, kept)")}`);
  for (const n of notes) out.push(`  ! ${n}`);
  if (opts.trial) {
    out.push(
      "",
      t(
        "시험 모드: 알리기만 하고 아무것도 막지 않는다(.stale.yml trial: true)",
        "trial: reports only, blocks nothing (.stale.yml trial: true)",
      ),
    );
  }
  out.push(
    "",
    t("에이전트가 읽는 파일:", "files agents read:"),
    ...(agentFiles.length > 0 ? agentFiles.map((a) => `  ${a}`) : [t("  (없음)", "  (none)")]),
    "",
    t("문서 머리말 양식(새 문서 맨 위에):", "document header (top of each new doc):"),
    "  ---",
    "  role: current        # current | plan | record | compare | view",
    "  topic: operations/ci # topics.yml",
    "  status: active       # plan: active | done | dropped",
    "  base: <commit>       # record / results",
    "  covers: [src/a.ts]   # optional",
    "  ---",
    "",
    t("AGENTS.md(또는 CLAUDE.md)에 넣을 몇 줄:", "lines for AGENTS.md (or CLAUDE.md):"),
    ...(lang === "en"
      ? [
          "  ## Keep context current (stop-stale-context)",
          "  - Start every new doc with a header (role, topic). The topic comes from topics.yml.",
          "  - Write each topic in its main document only; link to it elsewhere.",
          "  - When a plan is done, move a short result to the records folder and delete the plan.",
          "  - When you change a value, fix every other place that states it in the same commit.",
          "  - When you finish a task, run `stale check` and fix what it reports (or add `stale-ignore <rule>: reason`).",
          "  - Before opening a PR, follow the prompt from `stale review --base origin/main` to find doc lines this change made wrong, and fix them in the same PR.",
        ]
      : [
          "  ## 낡은 맥락 막기 (stop-stale-context)",
          "  - 새 문서 맨 위에 머리말(role, topic)을 붙인다. topic은 topics.yml에 있는 것.",
          "  - 같은 주제는 메인 문서 하나에 적고, 다른 곳에는 링크만 둔다.",
          "  - 계획이 끝나면 결과만 줄여 기록 폴더로 옮기고 계획은 지운다.",
          "  - 값을 바꾸면 그 값을 적은 다른 곳도 같은 커밋에서 고친다.",
          "  - 작업을 끝내면 `stale check`를 돌리고, 나온 것을 고치거나 `stale-ignore <규칙>: 이유`를 적는다.",
          "  - PR을 올리기 전에 `stale review --base origin/main`이 내는 지시문을 따라 이 변경 때문에 틀려진 문서 줄을 찾고, 같은 PR에서 고친다.",
        ]),
    "",
    t(
      "주석 처리한 코드·안 쓰는 코드(기존 도구):",
      "commented-out and unused code (existing tools):",
    ),
    ...(p.ts ? ["  npx knip"] : []),
    ...(p.py ? ["  ruff check --select ERA001 .", "  vulture . --min-confidence 80"] : []),
    ...(!p.ts && !p.py
      ? [t("  (TS·Python 프로젝트가 아님)", "  (not a TS or Python project)")]
      : []),
    "",
    t(
      "다른 말로 다시 쓴 낡은 문장(규칙이 못 찾음): 처음 한 번 stale audit | claude -p, 사람이 근거 줄을 보고 확인",
      "stale sentences reworded in other words (rules miss these): once, stale audit | claude -p, then a person checks the evidence lines",
    ),
    t(
      "PR마다(선택): stale review --base origin/main | claude -p, 두 번 돌려 합치고 사람이 근거 줄을 보고 확인",
      "on each PR (optional): stale review --base origin/main | claude -p, run it twice and merge, then a person checks the evidence lines",
    ),
    "",
    t(
      "다음: stale check → 옛 문제가 많으면 stale baseline(그 뒤 새로 생긴 것만 막는다)",
      "next: stale check → if there are many old problems, stale baseline (then only new ones block)",
    ),
  );
  console.log(out.join("\n"));
  return 0;
}
