import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";
import { makeContext, runRules } from "../src/engine.js";
import { configKeys, enables, optionDefs } from "../src/rules/options.js";
import { memorySnapshot } from "../src/snapshot.js";

const run = (files: Record<string, string>) =>
  runRules(makeContext(memorySnapshot(files), parseConfig("rules:\n  header: off\n")))
    .filter((f) => f.rule === "dead-option" && !f.ignored)
    .map((f) => f.key)
    .sort();

describe("dead-option", () => {
  it("TS: 켜는 곳이 없거나 테스트뿐인 옵션, false 상수", () => {
    expect(
      run({
        "src/options.ts": [
          "export interface SearchOptions {",
          "  fuzzy?: boolean;",
          "  strictMode?: boolean;",
          "  cacheResults?: boolean;",
          "  verbose?: boolean;",
          "}",
          "export const ENABLE_RERANK = false;",
        ].join("\n"),
        "src/app.ts": "search(q, { fuzzy: true, verbose: args.verbose });\n",
        "tests/search.test.ts": "search(q, { strictMode: true });\n",
        "docs/usage.md": "```ts\nsearch(q, { cacheResults: true })\n```\n",
      }),
    ).toEqual([
      "dead-option|src/options.ts|ENABLE_RERANK|const-off",
      "dead-option|src/options.ts|cacheResults|never",
      "dead-option|src/options.ts|strictMode|test-only",
    ]);
  });

  it("Python: 실험 스크립트에서만 켜는 필드, 켜는 곳 없는 인자", () => {
    expect(
      run({
        "app/settings.py": [
          "@dataclass",
          "class Settings:",
          "    use_cache: bool = False",
          "    debug_sql: bool = False",
          "    paginate: bool = False",
          "",
          "def load(path, strict=False, lazy: bool = False):",
          "    ...",
          "LEGACY_MODE = False",
        ].join("\n"),
        "app/main.py": "s = Settings(paginate=True)\nload(p, lazy=opts.lazy)\n",
        "experiments/run.py": "s = Settings(use_cache=True)\n",
        Makefile: "run:\n\tpython -m app\n",
      }),
    ).toEqual([
      "dead-option|app/settings.py|LEGACY_MODE|const-off",
      "dead-option|app/settings.py|debug_sql|never",
      "dead-option|app/settings.py|strict|never",
      "dead-option|app/settings.py|use_cache|test-only",
    ]);
  });

  it("명령 줄·설정 파일에서 켜면 산 옵션이다", () => {
    expect(
      run({
        "src/options.ts":
          "interface CliOptions {\n  dryRun?: boolean;\n  colorOutput?: boolean;\n}\n",
        "package.json": '{ "scripts": { "start": "node cli.js --dry-run" } }\n',
        "deploy/values.yml": "colorOutput: true\n",
      }),
    ).toEqual([]);
  });

  it("설정 파일에 있는데 읽는 코드가 없는 값", () => {
    expect(
      run({
        "config/app.json": '{\n  "timeout": 10,\n  "retryLimit": 3,\n  "db": { "host": "x" }\n}\n',
        "config/settings.yaml": "max_rows: 100\npage_size: 20\n",
        ".env.example": "API_URL=http://localhost\nLEGACY_TOKEN=\n",
        "src/load.ts": "const t = cfg.timeout;\nconst h = cfg.db.host;\nprocess.env.API_URL;\n",
        "app/page.py": "size = settings.PAGE_SIZE\n",
        "tests/x.test.ts": "cfg.retryLimit\n",
      }),
    ).toEqual([
      "dead-option|.env.example|LEGACY_TOKEN|config",
      "dead-option|config/app.json|retryLimit|config",
      "dead-option|config/settings.yaml|max_rows|config",
    ]);
  });

  it("정의 줄 위의 예외는 경고를 끝낸다", () => {
    const found = runRules(
      makeContext(
        memorySnapshot({
          "src/o.ts":
            "interface DeployFlags {\n  // stale-ignore dead-option: 배포 환경 변수로 켠다\n  canary?: boolean;\n}\n",
        }),
        parseConfig("rules:\n  header: off\n"),
      ),
    );
    expect(found.map((f) => [f.key, f.ignored])).toEqual([
      ["dead-option|src/o.ts|canary|never", "배포 환경 변수로 켠다"],
    ]);
  });

  it("$schema 같은 $ 키와 점 폴더의 도구 설정은 앱 설정 값으로 보지 않는다", () => {
    expect(
      run({
        "config/app.json": '{\n  "$schema": "./schema.json",\n  "timeout": 5\n}\n',
        ".claude/settings.json": '{\n  "$schema": "x",\n  "model": "y"\n}\n',
        "src/load.ts": "cfg.timeout;\n",
      }),
    ).toEqual([]);
  });

  it("값이 없으면 켜지는 옵션(`!== false`, `?? true`, 기본 켬 주석)은 기본 꺼짐으로 보지 않는다", () => {
    expect(
      run({
        "src/run.ts": [
          "export interface RunOptions {",
          "  factSearch?: boolean; // 기본 켬",
          "  cache?: boolean;",
          "  /** @default true */",
          "  color?: boolean;",
          "  retry?: boolean;",
          "  legacy?: boolean;",
          "}",
          "export function run(opts: RunOptions = {}) {",
          "  if (opts.factSearch !== false) search();",
          "  const c = opts.cache ?? true;",
          "  if (false === opts?.retry) return;",
          "  return opts.legacy;",
          "}",
        ].join("\n"),
        "app/conf.py": "def load(conf):\n    return getattr(conf, 'verbose_log', True)\n",
        "app/settings.py": "class AppSettings:\n    verbose_log: bool = False\n",
      }),
    ).toEqual(["dead-option|src/run.ts|legacy|never"]);
  });

  it("옵션·설정 타입이 아닌 일반 데이터 타입의 불 칸은 보지 않는다", () => {
    expect(
      run({
        "src/model/types.ts": [
          "export interface UsageSignals {",
          "  staticUnused?: boolean;",
          "  nested?: { inner?: boolean };",
          "}",
          "export type ScanFlags = {",
          "  deep?: boolean;",
          "};",
          "export interface Row { done?: boolean }",
        ].join("\n"),
        "app/models.py": "class Record:\n    archived: bool = False\n",
      }),
    ).toEqual(["dead-option|src/model/types.ts|deep|never"]);
  });
});

describe("작은 부품", () => {
  it("켜는 줄", () => {
    expect(enables("strictMode", "run({ strictMode: true })")).toBe(true);
    expect(enables("strictMode", "run({ strictMode: false })")).toBe(false);
    expect(enables("strictMode", "  strictMode?: boolean;")).toBe(false);
    expect(enables("strictMode", "const strictMode = opts.x;")).toBe(false);
    expect(enables("strictMode", "if (o.strictMode === true) {}")).toBe(false);
    expect(enables("use_cache", "s.use_cache = True")).toBe(true);
    expect(enables("use_cache", "    use_cache: bool = False")).toBe(false);
    expect(enables("dryRun", "node cli.js --dry-run")).toBe(true);
    expect(enables("dryRun", "node cli.js --dry-run=false")).toBe(false);
    expect(enables("dryRun", "node cli.js --dry-run-all")).toBe(false);
  });

  it("옵션 정의는 테스트·선언 파일에서 읽지 않는다", () => {
    expect(optionDefs("tests/a.test.ts", "  x?: boolean;")).toEqual([]);
    expect(optionDefs("src/a.d.ts", "  x?: boolean;")).toEqual([]);
    expect(optionDefs("src/a.ts", "interface AOptions {\n  x?: boolean;\n}")).toHaveLength(1);
    expect(optionDefs("src/a.ts", "interface Row {\n  x?: boolean;\n}")).toEqual([]);
  });

  it("설정 키와 줄", () => {
    expect(configKeys("c.yml", "a:\n  b: 1\n  c: [1, 2]\n")).toEqual([{ key: "b", line: 2 }]);
  });
});
