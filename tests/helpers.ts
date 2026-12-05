// 테스트용 임시 git 레포
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Git, gitRunner } from "../src/git.js";

export interface TempRepo {
  dir: string;
  git: Git;
  write(file: string, text: string): void;
  read(file: string): string;
  remove(file: string): void;
  commit(message: string): string;
}

export function tempRepo(fixture?: string): TempRepo {
  const dir = mkdtempSync(path.join(tmpdir(), "stale-"));
  if (fixture)
    cpSync(path.join(import.meta.dirname, "fixtures", fixture), dir, { recursive: true });
  const git = gitRunner(dir, { isolate: true });
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "test"]);
  git(["config", "core.autocrlf", "false"]);
  git(["config", "commit.gpgsign", "false"]);
  const full = (f: string) => path.join(dir, f);
  return {
    dir,
    git,
    write(file, text) {
      mkdirSync(path.dirname(full(file)), { recursive: true });
      writeFileSync(full(file), text);
    },
    read: (file) => readFileSync(full(file), "utf8"),
    remove: (file) => rmSync(full(file)),
    commit(message) {
      git(["add", "-A"]);
      git(["commit", "-qm", message, "--no-verify"]);
      return git(["rev-parse", "HEAD"]).trim();
    },
  };
}
