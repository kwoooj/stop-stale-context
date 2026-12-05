// git 실행. 레포마다 하나의 실행기를 만들고, 훅 안에서도 안전하게 다른 레포를 볼 수 있게 한다.
import { spawnSync } from "node:child_process";

/**
 * git이 훅에 넘기는, 레포를 고정하는 환경변수(`git rev-parse --local-env-vars`).
 * 이것이 남아 있으면 `git -C <다른 폴더>`도 훅을 부른 레포에 실행된다.
 */
export const LOCAL_GIT_ENV = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
];

export interface Git {
  /** 표준 출력. 실패하면 던진다(`ok`에 있는 종료 코드는 실패가 아니다) */
  (args: string[], opts?: { ok?: number[]; input?: string }): string;
  /** 표준 출력을 바이트로. 큰 파일 묶음 읽기용 */
  raw(args: string[], input: string): Buffer;
  /** 실패해도 던지지 않고 성공 여부만 */
  test(args: string[]): boolean;
  readonly cwd: string;
}

/**
 * `isolate`: 훅이 넘긴 레포 고정 환경변수를 떼고 `cwd`만 본다(테스트, 다른 레포).
 * 훅 안에서 그 레포 자신을 볼 때는 떼지 않는다(git이 고른 인덱스를 그대로 써야 한다).
 */
export function gitRunner(cwd: string, { isolate = false } = {}): Git {
  const env = { ...process.env };
  if (isolate) for (const name of LOCAL_GIT_ENV) delete env[name];
  const base = ["-C", cwd, "-c", "core.quotepath=off"];
  const spawn = (args: string[], input?: string) =>
    spawnSync("git", [...base, ...args], {
      env,
      input,
      maxBuffer: 256 * 1024 * 1024,
    });
  const run = ((args: string[], opts: { ok?: number[]; input?: string } = {}) => {
    const r = spawn(args, opts.input);
    if (r.status !== 0 && !(opts.ok ?? []).includes(r.status ?? -1)) {
      throw new Error(`git ${args.join(" ")}: ${r.stderr?.toString().trim()}`);
    }
    return r.stdout.toString("utf8");
  }) as Git;
  run.raw = (args, input) => {
    const r = spawn(args, input);
    if (r.status !== 0) throw new Error(`git ${args[0]}: ${r.stderr?.toString().trim()}`);
    return r.stdout;
  };
  run.test = (args) => spawn(args).status === 0;
  Object.defineProperty(run, "cwd", { value: cwd });
  return run;
}

/** 레포 뿌리. git 레포가 아니면 undefined */
export function repoRoot(cwd: string): string | undefined {
  const r = spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : undefined;
}
