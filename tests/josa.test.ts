import { describe, expect, it } from "vitest";
import { josa } from "../src/josa.js";

describe("josa", () => {
  it("숫자는 끝까지 읽은 소리로 고른다", () => {
    expect(josa("30", "으로/로")).toBe("30으로");
    expect(josa("10", "이/가")).toBe("10이");
    expect(josa("5", "이/가")).toBe("5가");
    expect(josa("7", "으로/로")).toBe("7로");
    expect(josa("1.5", "을/를")).toBe("1.5를");
  });

  it("한글은 받침으로, ㄹ 받침은 '로'를 쓴다", () => {
    expect(josa("검색", "이/가")).toBe("검색이");
    expect(josa("서울", "으로/로")).toBe("서울로");
    expect(josa("기준", "으로/로")).toBe("기준으로");
    expect(josa("파일", "을/를")).toBe("파일을");
  });

  it("영어 이름은 확실한 끝소리만 고른다", () => {
    expect(josa("retryLimit", "을/를")).toBe("retryLimit을");
    expect(josa("dryRun", "을/를")).toBe("dryRun을");
    expect(josa("SEARCH_TIMEOUT_SECONDS", "이/가")).toBe("SEARCH_TIMEOUT_SECONDS가");
    expect(josa("verbose", "이/가")).toBe("verbose가");
    expect(josa("config.yml", "으로/로")).toBe("config.yml로");
    expect(josa(".stale-baseline.json", "이/가")).toBe(".stale-baseline.json이");
    expect(josa("docs/a.md", "이/가")).toBe("docs/a.md가");
    expect(josa("test", "을/를")).toBe("test를");
    expect(josa("check", "을/를")).toBe("check를");
    expect(josa("back", "을/를")).toBe("back을");
  });

  it("끝의 기호는 건너뛰고, 모르면 두 조사를 다 적는다", () => {
    expect(josa('"30"', "으로/로")).toBe('"30"으로');
    expect(josa("web", "이/가")).toBe("web이(가)");
    expect(josa("...", "으로/로")).toBe("...(으)로");
  });
});
