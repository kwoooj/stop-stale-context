// 레포 한 상태(작업 트리, 인덱스, 커밋 하나)의 파일 목록과 글. 규칙은 이것만 보고, git·디스크는 여기서만 읽는다.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Git } from "./git.js";
import { matchAny } from "./glob.js";

export type SnapshotKind = "worktree" | "index" | "rev";

export interface Snapshot {
  readonly kind: SnapshotKind;
  readonly rev?: string;
  /** 추적 파일(무시 경로 제외), 경로 순 */
  readonly files: readonly string[];
  /** 글로 읽을 수 있는 파일의 글(줄 끝은 \n). 바이너리·너무 큰 파일·없는 파일은 undefined */
  text(file: string): string | undefined;
  /** 파일이나 폴더가 이 상태에 있는가 */
  exists(p: string): boolean;
  /** `base` 커밋 뒤 이 상태까지 바뀐 파일(`paths` 안). base를 모르면 undefined */
  changedSince(base: string, paths: string[]): string[] | undefined;
}

const TEXT_EXT =
  /\.(?:md|mdx|txt|ts|tsx|mts|cts|js|jsx|mjs|cjs|py|pyi|json|jsonc|ya?ml|toml|ini|cfg|sh|bash|env|example|sample|properties|gradle|kts?|java|go|rs|rb|sql|html|css|scss)$/i;
const TEXT_NAME = /(?:^|\/)(?:Makefile|Dockerfile|Procfile|\.env[\w.-]*|[\w.-]*rc)$/;
export const MAX_BYTES = 1024 * 1024;

export const isTextPath = (file: string) => TEXT_EXT.test(file) || TEXT_NAME.test(file);

const normalize = (s: string) => s.replace(/\r\n?/g, "\n");

function dirsOf(files: readonly string[]): Set<string> {
  const all = new Set<string>();
  for (const f of files) {
    const parts = f.split("/");
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join("/"));
  }
  return all;
}

const nulSplit = (s: string) => s.split("\0").filter(Boolean);

/** `git cat-file --batch` 한 번으로 여러 파일 글을 읽는다 */
function batchRead(git: Git, specs: string[]): (string | undefined)[] {
  if (specs.length === 0) return [];
  const out = git.raw(["cat-file", "--batch"], `${specs.join("\n")}\n`);
  const texts: (string | undefined)[] = [];
  let at = 0;
  for (let i = 0; i < specs.length; i++) {
    const nl = out.indexOf(10, at);
    const header = out.subarray(at, nl).toString("utf8");
    at = nl + 1;
    const m = header.match(/ (\w+) (\d+)$/);
    if (!m || header.endsWith(" missing")) {
      texts.push(undefined);
      continue;
    }
    const size = Number(m[2]);
    const body = out.subarray(at, at + size);
    at += size + 1;
    const ok = m[1] === "blob" && size <= MAX_BYTES && !body.includes(0);
    texts.push(ok ? normalize(body.toString("utf8")) : undefined);
  }
  return texts;
}

export interface SnapshotOptions {
  ignore?: readonly string[];
}

export function openSnapshot(
  git: Git,
  kind: SnapshotKind,
  rev?: string,
  { ignore = [] }: SnapshotOptions = {},
): Snapshot {
  const root = git.cwd;
  let listed: string[];
  if (kind === "worktree") {
    listed = nulSplit(git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]));
    listed = listed.filter((f) => existsSync(path.join(root, f)));
  } else if (kind === "index") {
    listed = nulSplit(git(["ls-files", "-z", "--cached"]));
  } else {
    listed = nulSplit(git(["ls-tree", "-r", "-z", "--name-only", rev ?? "HEAD"]));
  }
  const files = [...new Set(listed)].filter((f) => !matchAny(f, ignore)).sort();
  const dirs = dirsOf(files);
  const texts = new Map<string, string | undefined>();
  const textFiles = files.filter(isTextPath);
  if (kind === "worktree") {
    for (const f of textFiles) {
      const full = path.join(root, f);
      try {
        if (statSync(full).size > MAX_BYTES) continue;
        const buf = readFileSync(full);
        if (!buf.includes(0)) texts.set(f, normalize(buf.toString("utf8")));
      } catch {
        // 읽는 사이에 지워진 파일
      }
    }
  } else {
    const prefix = kind === "index" ? ":" : `${rev ?? "HEAD"}:`;
    const read = batchRead(
      git,
      textFiles.map((f) => prefix + f),
    );
    textFiles.forEach((f, i) => {
      texts.set(f, read[i]);
    });
  }
  const resolves = (base: string) =>
    git.test(["rev-parse", "--verify", "--quiet", `${base}^{commit}`]);
  return {
    kind,
    ...(rev ? { rev } : {}),
    files,
    text: (f) => texts.get(f),
    exists: (p) => dirs.has(p.replace(/\/+$/, "")),
    changedSince(base, paths) {
      if (!resolves(base)) return undefined;
      const where = ["--", ...paths.map((p) => `:(literal)${p.replace(/\/+$/, "")}`)];
      let out: string;
      if (kind === "worktree") {
        out = git(["diff", "--name-only", "-z", base, ...where]);
        out += git(["ls-files", "-z", "--others", "--exclude-standard", ...where]);
      } else if (kind === "index") {
        out = git(["diff", "--cached", "--name-only", "-z", base, ...where]);
      } else {
        out = git(["diff", "--name-only", "-z", base, rev ?? "HEAD", ...where]);
      }
      return [...new Set(nulSplit(out))].sort();
    },
  };
}

/** 테스트용: 메모리 속 파일로 만든 상태. `changed`는 기준 커밋 → 그 뒤 바뀐 파일 */
export function memorySnapshot(
  files: Record<string, string>,
  changed: Record<string, string[]> = {},
): Snapshot {
  const names = Object.keys(files).sort();
  const dirs = dirsOf(names);
  const under = (f: string, p: string) => f === p || f.startsWith(`${p.replace(/\/+$/, "")}/`);
  return {
    kind: "worktree",
    files: names,
    text: (f) => (f in files ? normalize(files[f] as string) : undefined),
    exists: (p) => dirs.has(p.replace(/\/+$/, "")),
    changedSince: (base, paths) => changed[base]?.filter((f) => paths.some((p) => under(f, p))),
  };
}
