// 무엇을 막나 고르기. 커밋 훅은 이 커밋이 고친 파일에서 생긴 문제만, CI는 기준(최신 main) 위에서 이 PR이 만든 것만,
// 그냥 check는 레포 전체. 도입 전 문제는 기준 파일(.stale-baseline.json)에 있으면 막지 않는다. 레포에 상태를 쓰지 않는다.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CONFIG_FILE, type Config, parseConfig } from "./config.js";
import { changeSince, stagedChange, worktreeChange } from "./diff.js";
import { makeContext, runRules } from "./engine.js";
import type { Git } from "./git.js";
import { josa } from "./josa.js";
import type { Finding } from "./rules/types.js";
import { openSnapshot } from "./snapshot.js";

export type Mode = { kind: "repo" } | { kind: "staged" } | { kind: "base"; base: string };

export interface CheckResult {
  mode: Mode;
  config: Config;
  /** 범위 안에서 아직 안 끝난 문제(이것이 남으면 막는다) */
  open: Finding[];
  /** 범위 안에서 stale-ignore로 끝낸 문제 */
  handled: Finding[];
  /** 기준 파일에 있어 막지 않은 옛 문제 */
  baselined: Finding[];
  /** 막는가(시험 모드면 언제나 아니다) */
  blocked: boolean;
}

export function loadConfig(root: string): Config {
  const file = path.join(root, CONFIG_FILE);
  return parseConfig(existsSync(file) ? readFileSync(file, "utf8") : undefined);
}

export interface Baseline {
  keys: Set<string>;
  exists: boolean;
}

export function loadBaseline(root: string, config: Config): Baseline {
  const file = path.join(root, config.baseline);
  if (!existsSync(file)) return { keys: new Set(), exists: false };
  const data = JSON.parse(readFileSync(file, "utf8")) as { findings?: unknown };
  const keys = Array.isArray(data.findings)
    ? data.findings.filter((k): k is string => typeof k === "string")
    : [];
  return { keys: new Set(keys), exists: true };
}

export function writeBaseline(root: string, config: Config, keys: Iterable<string>): string {
  const file = path.join(root, config.baseline);
  const body = {
    note: "stale baseline: 도입 전부터 있던 문제. 줄기만 한다(stale baseline --prune). 손으로 더하지 않는다",
    findings: [...new Set(keys)].sort(),
  };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  return file;
}

/** 레포 전체를 지금 작업 트리 기준으로 본 문제 */
export function repoFindings(git: Git, config: Config): Finding[] {
  const snap = openSnapshot(git, "worktree", undefined, { ignore: config.ignore });
  return runRules(makeContext(snap, config, worktreeChange(git)));
}

export function check(git: Git, mode: Mode, overrides: Partial<Config> = {}): CheckResult {
  const config = { ...loadConfig(git.cwd), ...overrides };
  const ignore = { ignore: config.ignore };
  let all: Finding[];
  let inScope: (f: Finding) => boolean;
  if (mode.kind === "repo") {
    all = repoFindings(git, config);
    inScope = () => true;
  } else if (mode.kind === "staged") {
    const change = stagedChange(git);
    const touched = new Set(change.filter((d) => !d.deleted).map((d) => d.file));
    const snap = openSnapshot(git, "index", undefined, ignore);
    all = runRules(makeContext(snap, config, change));
    inScope = (f) =>
      Boolean(f.fromChange) || touched.has(f.file) || (f.related ?? []).some((r) => touched.has(r));
  } else {
    let base = mode.base;
    try {
      base = git(["merge-base", mode.base, "HEAD"]).trim();
    } catch {
      // 이력이 이어지지 않으면 기준 그대로
    }
    const head = openSnapshot(git, "worktree", undefined, ignore);
    all = runRules(makeContext(head, config, changeSince(git, base)));
    const before = runRules(makeContext(openSnapshot(git, "rev", base, ignore), config));
    const old = new Set(before.map((f) => f.key));
    inScope = (f) => Boolean(f.fromChange) || !old.has(f.key);
  }
  const baseline = loadBaseline(git.cwd, config);
  const scoped = all.filter(inScope);
  const isOld = (f: Finding) => !f.fromChange && baseline.keys.has(f.key);
  const open = scoped.filter((f) => f.ignored === undefined && !isOld(f));
  return {
    mode,
    config,
    open: sortFindings(open),
    handled: sortFindings(scoped.filter((f) => f.ignored !== undefined && !isOld(f))),
    baselined: sortFindings(scoped.filter((f) => f.ignored === undefined && isOld(f))),
    blocked: open.length > 0 && !config.trial,
  };
}

export function sortFindings(fs: Finding[]): Finding[] {
  const rank = (f: Finding) => (f.severity === "fail" ? 0 : 1);
  return [...fs].sort(
    (a, b) => rank(a) - rank(b) || a.file.localeCompare(b.file) || a.line - b.line,
  );
}

/** 기준 파일 만들기(없을 때만). 있으면 줄이기(--prune)만 한다. 돌려주는 것: 적은 수, 지운 수 */
export function baseline(
  git: Git,
  { prune = false }: { prune?: boolean } = {},
): { file: string; kept: number; removed: number; created: boolean } {
  const config = loadConfig(git.cwd);
  const current = repoFindings(git, config).filter((f) => !f.fromChange && f.ignored === undefined);
  const now = new Set(current.map((f) => f.key));
  const existing = loadBaseline(git.cwd, config);
  if (!existing.exists) {
    if (prune) throw new Error(`${config.baseline} 없음`);
    const file = writeBaseline(git.cwd, config, now);
    return { file, kept: now.size, removed: 0, created: true };
  }
  if (!prune) {
    throw new Error(
      `${josa(config.baseline, "이/가")} 이미 있다. 기준 파일은 줄기만 한다: stale baseline --prune`,
    );
  }
  const kept = [...existing.keys].filter((k) => now.has(k));
  const file = writeBaseline(git.cwd, config, kept);
  return { file, kept: kept.length, removed: existing.keys.size - kept.length, created: false };
}

/** 기준 파일에 남은 옛 문제(정리할 목록) */
export function todo(git: Git): Finding[] {
  const config = loadConfig(git.cwd);
  const b = loadBaseline(git.cwd, config);
  return sortFindings(
    repoFindings(git, config).filter(
      (f) => !f.fromChange && f.ignored === undefined && b.keys.has(f.key),
    ),
  );
}
