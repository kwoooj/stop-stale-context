// dead-option: "이거 켜진 거야?" TS·Python에서
// ① 기본 꺼진 불 옵션(`name?: boolean`, `name: bool = False`, `def f(name=False)`)을 켜는 곳이 없거나 테스트·실험뿐
// ② `const NAME = false`처럼 꺼진 채 고정된 상수
// ③ 앱 설정 파일(.stale.yml configFiles)에 적혔는데 어느 코드도 읽지 않는 값
// 켜는 곳은 코드·설정·스크립트에서 `name: true`, `name=True`, `obj.name = true`, `--name` 같은 줄이다.
// 값을 넘겨받아 전하는 줄(`name: args.name`)도 켜는 길로 본다(확실하지 않은 것은 알리지 않는다).
// 옵션으로 보는 것: 이름이 Options·Config·Settings·Flags 따위로 끝나는 interface·type·class의 불 칸,
// 함수의 `name=False` 인자, false 상수. 일반 데이터 타입의 불 칸은 보지 않는다.
// 읽는 곳이 `name !== false`·`name ?? true`처럼 값이 없으면 켜는 꼴이거나 "기본 켬"이라 적힌 칸은 기본 켬이라 보지 않는다.

import { parse } from "yaml";
import { matchAny } from "../glob.js";
import { josa } from "../josa.js";
import { TEST_FILE } from "./leftover.js";
import type { Context, Raw, Rule } from "./types.js";

interface OptionDef {
  name: string;
  /** 정의 줄과 그 위 두 줄(기본값 주석을 보려고) */
  near: string;
  file: string;
  line: number;
  kind: "flag" | "const";
}

const TS_SOURCE = /\.(?:ts|mts|cts)$/;
const PY_SOURCE = /\.py$/;
const CODE = /\.(?:[cm]?[jt]sx?|py|sh|bash)$/;

const TS_FLAG = /^\s*(?:readonly\s+)?([A-Za-z_]\w*)\?\s*:\s*boolean\s*[;,]?\s*(?:\/\/.*)?$/;
const TS_CONST =
  /^\s*(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*(?::\s*boolean)?\s*=\s*false\s*;?\s*(?:\/\/.*)?$/;
const PY_FIELD = /^\s+([a-z_]\w*)\s*:\s*bool\s*=\s*False\b/;
const PY_CONST = /^([A-Z][A-Z0-9_]*)\s*(?::\s*bool)?\s*=\s*False\s*(?:#.*)?$/;
const PY_PARAM = /([a-z_]\w*)\s*(?::\s*bool)?\s*=\s*False\b/g;
/** 옵션을 담는 타입의 이름 */
export const OPTION_OWNER =
  /(?:Options?|Opts|Config|Configuration|Settings|Flags|Features|Toggles|Params|Args|Arguments|Prefs|Preferences)$/;
const TS_OWNER =
  /^\s*(?:export\s+)?(?:declare\s+)?(?:abstract\s+)?(?:interface|type|class)\s+([A-Za-z_]\w*)/;
const braces = (l: string) => (l.match(/\{/g) ?? []).length - (l.match(/\}/g) ?? []).length;

export function optionDefs(file: string, text: string): OptionDef[] {
  if (TEST_FILE.test(file) || file.endsWith(".d.ts")) return [];
  const ts = TS_SOURCE.test(file);
  const py = PY_SOURCE.test(file);
  if (!ts && !py) return [];
  const out: OptionDef[] = [];
  const lines = text.split("\n");
  // 지금 줄을 감싼 가장 바깥 타입(TS: 중괄호 깊이, Python: 들여쓰기)
  let owner: string | undefined;
  let depth = 0;
  lines.forEach((l, i) => {
    const line = i + 1;
    const near = lines.slice(Math.max(0, i - 2), i + 1).join("\n");
    const add = (name: string, kind: OptionDef["kind"]) =>
      out.push({ name, near, file, line, kind });
    if (ts) {
      if (depth === 0) owner = l.match(TS_OWNER)?.[1];
      const f = l.match(TS_FLAG);
      if (f?.[1] && depth > 0 && owner && OPTION_OWNER.test(owner)) add(f[1], "flag");
      const c = l.match(TS_CONST);
      if (c?.[1] && depth === 0) add(c[1], "const");
      depth = Math.max(0, depth + braces(l));
      return;
    }
    if (/^\S/.test(l) && !/^[@#]/.test(l)) owner = l.match(/^class\s+([A-Za-z_]\w*)/)?.[1];
    const f = l.match(PY_FIELD);
    if (f?.[1] && owner && OPTION_OWNER.test(owner)) add(f[1], "flag");
    const c = l.match(PY_CONST);
    if (c?.[1]) add(c[1], "const");
    if (/^\s*(?:async\s+)?def\s+\w+\s*\(/.test(l)) {
      for (const m of l.matchAll(PY_PARAM)) {
        if (m[1] && m[1] !== "self") add(m[1], "flag");
      }
    }
  });
  return out;
}

const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/_/g, "-")
    .toLowerCase();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const OFF = /^\s*(?:false|False|None|undefined|null|0|"false"|'false')\b/;
const TYPE = /^\s*(?:boolean|bool|string|number|int|str|Optional|Literal)\b/;

/** 이 줄이 옵션을 켜는(또는 값을 넘겨 주는) 줄인가 */
export function enables(name: string, text: string): boolean {
  const assign = new RegExp(`(?<![\\w$])["']?${esc(name)}["']?\\s*(?:=(?!=)|:)(.*)$`);
  const m = text.match(assign);
  if (m) {
    const before = text.slice(0, m.index ?? 0);
    const value = m[1] ?? "";
    const binding = /\b(?:const|let|var|def|function|val)\s+$/.test(before);
    if (!binding && value.trim() !== "" && !OFF.test(value) && !TYPE.test(value)) return true;
  }
  const flag = new RegExp(`(?<![\\w-])--${esc(kebab(name))}(?![\\w-])(?!=(?:false|0)\\b)`);
  return flag.test(text);
}

const DEFAULT_ON_NOTE = /@default\s+true|default:?\s*true|기본\s*(?:값\s*)?(?:켬|켜짐|true)/i;

/** 값이 없으면 켜진 것으로 읽는 옵션인가(`x !== false`, `x ?? true`, `getattr(o, "x", True)`, "기본 켬" 주석) */
export function defaultOn(name: string, near: string, code: readonly string[]): boolean {
  if (DEFAULT_ON_NOTE.test(near)) return true;
  const n = esc(name);
  const reads = new RegExp(
    [
      `\\b${n}\\s*[!=]==?\\s*false\\b`,
      `\\bfalse\\s*[!=]==?\\s*[\\w.?]*\\b${n}\\b`,
      `\\b${n}\\s*\\?\\?\\s*true\\b`,
      `\\b${n}\\s+is\\s+not\\s+False\\b`,
      `["']${n}["']\\s*,\\s*True\\s*\\)`,
    ].join("|"),
  );
  return code.some((t) => t.includes(name) && reads.test(t));
}

interface Site {
  file: string;
  line: number;
}

/** 앱 설정 파일의 키와 줄 */
export function configKeys(file: string, text: string): { key: string; line: number }[] {
  const lines = text.split("\n");
  const lineOf = (key: string) => {
    const re = new RegExp(`(?:^|[\\s{,])["']?${esc(key)}["']?\\s*[:=]`);
    const i = lines.findIndex((l) => re.test(l));
    return i < 0 ? 1 : i + 1;
  };
  if (/(?:^|\/)\.env[\w.-]*$/.test(file)) {
    return lines.flatMap((l, i) => {
      const m = l.match(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/);
      return m?.[1] ? [{ key: m[1], line: i + 1 }] : [];
    });
  }
  let data: unknown;
  try {
    data = parse(text);
  } catch {
    return [];
  }
  const keys = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) for (const x of v) walk(x);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (x === null || typeof x !== "object") keys.add(k);
        walk(x);
      }
    }
  };
  walk(data);
  // `$schema` 같은 `$` 키는 편집기·검증기가 읽는 표준 키다
  return [...keys].filter((k) => !k.startsWith("$")).map((key) => ({ key, line: lineOf(key) }));
}

const norm = (s: string) => s.toLowerCase().replace(/[_-]/g, "");

export const deadOption: Rule = (ctx: Context) => {
  const { snap, config, t } = ctx;
  const out: Raw[] = [];
  const isExperiment = (f: string) => TEST_FILE.test(f) || matchAny(f, config.experiments);
  const texts = snap.files.flatMap((f) => {
    const text = snap.text(f);
    return text === undefined ? [] : [{ file: f, text, lines: text.split("\n") }];
  });

  // ①② 옵션 정의와 켜는 곳
  const defs = texts.flatMap((x) => optionDefs(x.file, x.text));
  const siteFiles = texts.filter((x) => !/\.mdx?$/i.test(x.file));
  const codeTexts = siteFiles.filter((x) => CODE.test(x.file)).map((x) => x.text);
  for (const d of defs) {
    if (d.kind === "flag" && defaultOn(d.name, d.near, codeTexts)) continue;
    const sites: Site[] = [];
    const quick = new RegExp(`${esc(d.name)}|--${esc(kebab(d.name))}`);
    for (const x of siteFiles) {
      if (!quick.test(x.text)) continue;
      x.lines.forEach((l, i) => {
        if (x.file === d.file && i + 1 === d.line) return;
        if (enables(d.name, l)) sites.push({ file: x.file, line: i + 1 });
      });
    }
    const live = sites.filter((s) => !isExperiment(s.file));
    if (live.length > 0) continue;
    const first = sites[0];
    const todo = t(
      "쓰는 옵션이면 기본으로 켜거나 켜는 곳을 두고, 안 쓰면 지운다(배포 환경에서 켜면 stale-ignore에 어디서 켜는지)",
      "turn it on by default or wire it, or delete it (if deployment turns it on, stale-ignore with where)",
    );
    if (first) {
      out.push({
        kind: `${d.name}|test-only`,
        file: d.file,
        line: d.line,
        what: t(
          `옵션 ${josa(d.name, "을/를")} 켜는 곳이 테스트·실험뿐(${first.file}:${first.line})`,
          `option ${d.name} is only turned on in tests or experiments (${first.file}:${first.line})`,
        ),
        todo,
      });
    } else {
      out.push({
        kind: `${d.name}|${d.kind === "const" ? "const-off" : "never"}`,
        file: d.file,
        line: d.line,
        what:
          d.kind === "const"
            ? t(
                `${josa(d.name, "이/가")} false로 고정되어 켜지는 일이 없음`,
                `${d.name} is fixed to false and never turned on`,
              )
            : t(
                `옵션 ${d.name}(기본 꺼짐)을 켜는 곳이 없음`,
                `option ${d.name} (off by default) is never turned on`,
              ),
        todo,
      });
    }
  }

  // ③ 설정 파일에 적혔는데 코드가 읽지 않는 값
  // 점 폴더(.claude/, .vscode/ 등)의 파일은 도구 설정이라 앱 설정으로 보지 않는다
  const configs = texts.filter(
    (x) => matchAny(x.file, config.configFiles) && !/(?:^|\/)\.[^/]+\//.test(x.file),
  );
  if (configs.length === 0) return out;
  const tokens = new Set<string>();
  for (const x of texts) {
    if (!CODE.test(x.file) || TEST_FILE.test(x.file)) continue;
    for (const m of x.text.matchAll(/[A-Za-z_][\w-]*/g)) tokens.add(norm(m[0]));
  }
  for (const c of configs) {
    for (const { key, line } of configKeys(c.file, c.text)) {
      if (tokens.has(norm(key))) continue;
      out.push({
        kind: `${key}|config`,
        file: c.file,
        line,
        what: t(
          `설정 값 ${josa(key, "을/를")} 읽는 코드가 없음`,
          `no code reads the setting ${key}`,
        ),
        todo: t("지우거나, 쓸 값이면 읽는 코드를 둔다", "delete it, or add the code that reads it"),
      });
    }
  }
  return out;
};
