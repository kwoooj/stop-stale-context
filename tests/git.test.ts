import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitRunner, LOCAL_GIT_ENV, repoRoot } from "../src/git.js";

describe("git", () => {
  it("LOCAL_GIT_ENV가 git 자신의 목록을 모두 담는다", () => {
    const out = spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).stdout;
    for (const name of out.split("\n").filter(Boolean)) expect(LOCAL_GIT_ENV).toContain(name);
  });

  it("임시 레포에서 명령을 돌리고 실패를 던진다", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "stale-git-"));
    const git = gitRunner(dir, { isolate: true });
    git(["init", "-q"]);
    expect(repoRoot(dir)).toBeDefined();
    expect(() => git(["rev-parse", "--verify", "nope"])).toThrow();
    expect(git.test(["rev-parse", "--verify", "nope"])).toBe(false);
  });
});
