// 명령 줄 입구: check, baseline, report --todo, explain, audit, review, init
import { appendFileSync } from "node:fs";
import { auditGuide, auditPrompt, auditTargets, parsePart, slicePart } from "./audit.js";
import { baseline, check, loadConfig, type Mode, todo } from "./check.js";
import type { Config, Lang } from "./config.js";
import { explain } from "./explain.js";
import { findingLines, formatMarkdown, formatText } from "./format.js";
import { gitRunner, repoRoot } from "./git.js";
import { init } from "./init.js";
import { reviewGuide, reviewPrompt, reviewRange } from "./review.js";
import { openSnapshot } from "./snapshot.js";

export const VERSION = "0.1.1";

const HELP = `stale — 낡은 맥락이 생기는 그 커밋과 PR에서 알린다 / stop stale context in the commit and PR that create it

  stale check                 레포 전체(작업 트리) / whole repo
  stale check --staged        커밋 훅: 이 커밋이 고친 파일 / pre-commit: files in this commit
  stale check --base <rev>    CI: 이 PR이 만든 것만 / CI: only what this PR adds
      --trial                 막지 않고 보여 주기만 / report only, never block
      --lang ko|en
  stale baseline [--prune]    도입 전 문제 묶기(있으면 줄이기만) / record existing problems (prune only after)
  stale report --todo         기준선에 남은 옛 문제 / old problems left in the baseline
  stale explain [<rule>]      규칙 설명 / rule help
  stale audit [--part 1/4]    다른 말로 쓴 낡은 문장 조사 지시문(에이전트용) / prompt for an agent to find reworded stale sentences
  stale review [--base <rev>] 이 PR 때문에 틀려진 문서 문장 검사 지시문(에이전트용) / prompt for an agent to find doc sentences this PR made wrong
  stale init [--trial] [--ci github|gitlab|both|none]
`;

interface Args {
  cmd: string | undefined;
  flags: Map<string, string | true>;
  rest: string[];
}

function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string | true>();
  const rest: string[] = [];
  const valued = new Set(["--base", "--lang", "--ci", "--hook-command", "--part"]);
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a.startsWith("--")) {
      const [k, v] = a.split("=", 2) as [string, string | undefined];
      if (v !== undefined) flags.set(k, v);
      else if (valued.has(k) && argv[i + 1] !== undefined) flags.set(k, argv[++i] as string);
      else flags.set(k, true);
    } else rest.push(a);
  }
  return { cmd: argv[0], flags, rest };
}

export async function main(argv: string[], cwd: string): Promise<number> {
  const { cmd, flags, rest } = parseArgs(argv);
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(HELP);
    return 0;
  }
  if (cmd === "--version") {
    console.log(VERSION);
    return 0;
  }
  const langFlag = flags.get("--lang");
  const lang: Lang | undefined = langFlag === "en" || langFlag === "ko" ? langFlag : undefined;
  if (cmd === "explain") {
    const root = repoRoot(cwd);
    const text = explain(rest[0], lang ?? (root ? loadConfig(root).lang : "ko"));
    if (!text) {
      console.error(`unknown rule: ${rest[0]}\n${explain(undefined, lang ?? "ko")}`);
      return 2;
    }
    console.log(text);
    return 0;
  }
  const root = repoRoot(cwd);
  if (!root) {
    console.error("stale: git 레포 안에서 실행한다 / run inside a git repository");
    return 2;
  }
  // 커밋 훅 안에서는 git이 고른 인덱스를 그대로 쓴다(레포 고정 환경변수를 떼지 않는다)
  const git = gitRunner(root);
  try {
    if (cmd === "check") {
      const base = flags.get("--base");
      const mode: Mode = flags.has("--staged")
        ? { kind: "staged" }
        : typeof base === "string"
          ? { kind: "base", base }
          : { kind: "repo" };
      const overrides: Partial<Config> = {};
      if (flags.has("--trial")) overrides.trial = true;
      if (lang) overrides.lang = lang;
      const r = check(git, mode, overrides);
      // 커밋 훅은 문제가 없으면 조용히 지나간다
      if (mode.kind !== "staged" || r.open.length > 0) console.log(formatText(r));
      const summaryFile = process.env.GITHUB_STEP_SUMMARY;
      if (summaryFile && mode.kind !== "staged")
        appendFileSync(summaryFile, `${formatMarkdown(r)}\n`);
      return r.blocked ? 1 : 0;
    }
    if (cmd === "baseline") {
      const r = baseline(git, { prune: flags.has("--prune") });
      console.log(
        r.created
          ? `baseline: ${r.kept} → ${r.file}`
          : `baseline --prune: ${r.kept} (−${r.removed}) → ${r.file}`,
      );
      return 0;
    }
    if (cmd === "report") {
      if (!flags.has("--todo")) {
        console.error("stale report --todo");
        return 2;
      }
      const list = todo(git);
      console.log(`baseline todo: ${list.length}`);
      for (const line of findingLines(list)) console.log(line);
      return 0;
    }
    if (cmd === "audit") {
      const config = { ...loadConfig(root), ...(lang ? { lang } : {}) };
      const partFlag = flags.get("--part");
      const part = typeof partFlag === "string" ? parsePart(partFlag) : undefined;
      if (partFlag !== undefined && !part) {
        console.error("stale audit --part <n>/<total> (예: --part 1/4)");
        return 2;
      }
      const all = auditTargets(
        openSnapshot(git, "worktree", undefined, { ignore: config.ignore }),
        config,
      );
      const docs = part ? slicePart(all, part[0], part[1]) : all;
      console.error(auditGuide(docs.length, config.lang));
      console.log(auditPrompt(docs, config, part));
      return 0;
    }
    if (cmd === "review") {
      const config = { ...loadConfig(root), ...(lang ? { lang } : {}) };
      const base = flags.get("--base");
      const range = reviewRange(git, config, typeof base === "string" ? base : undefined);
      console.error(reviewGuide(range, config.lang));
      console.log(reviewPrompt(range, config));
      return 0;
    }
    if (cmd === "init") {
      const ci = flags.get("--ci");
      const hook = flags.get("--hook-command");
      return init(git, {
        trial: flags.has("--trial"),
        ...(typeof ci === "string" ? { ci } : {}),
        ...(typeof hook === "string" ? { hookCommand: hook } : {}),
        ...(lang ? { lang } : {}),
      });
    }
  } catch (e) {
    console.error(`stale: ${(e as Error).message}`);
    return 2;
  }
  console.error(HELP);
  return 2;
}
