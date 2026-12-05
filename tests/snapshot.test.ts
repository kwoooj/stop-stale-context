import { describe, expect, it } from "vitest";
import { openSnapshot } from "../src/snapshot.js";
import { tempRepo } from "./helpers.js";

describe("스냅숏", () => {
  it("작업 트리·인덱스·커밋을 따로 읽는다", () => {
    const { git, write, commit } = tempRepo();
    write("docs/a.md", "one\r\n");
    write("img.png", "\0\0");
    write("ignored/x.md", "x");
    commit("c1");
    write("docs/a.md", "two\n");
    git(["add", "docs/a.md"]);
    write("docs/a.md", "three\n");
    write("docs/new.md", "new\n");
    const opts = { ignore: ["ignored/"] };
    const wt = openSnapshot(git, "worktree", undefined, opts);
    const idx = openSnapshot(git, "index", undefined, opts);
    const head = openSnapshot(git, "rev", "HEAD", opts);
    expect(wt.files).toEqual(["docs/a.md", "docs/new.md", "img.png"]);
    expect(wt.text("docs/a.md")).toBe("three\n");
    expect(idx.text("docs/a.md")).toBe("two\n");
    expect(head.text("docs/a.md")).toBe("one\n");
    expect(head.text("img.png")).toBeUndefined();
    expect(head.exists("docs")).toBe(true);
    expect(idx.files).not.toContain("docs/new.md");
    expect(wt.changedSince("HEAD", ["docs/"])).toEqual(["docs/a.md", "docs/new.md"]);
    expect(idx.changedSince("HEAD", ["docs"])).toEqual(["docs/a.md"]);
    expect(head.changedSince("HEAD", ["docs"])).toEqual([]);
    expect(head.changedSince("nope", ["docs"])).toBeUndefined();
  });
});
