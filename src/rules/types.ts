import type { Config, RuleName, Severity } from "../config.js";
import type { FileDiff } from "../diff.js";
import type { Header, Topics } from "../doc.js";
import type { Snapshot } from "../snapshot.js";

export interface Finding {
  rule: RuleName;
  severity: Severity;
  file: string;
  line: number;
  /** 무엇이 문제인가 */
  what: string;
  /** 무엇을 하면 끝나나 */
  todo: string;
  /** 줄 번호 없이 같은 문제를 알아보는 열쇠(기준선, PR 전후 비교) */
  key: string;
  /** 이 문제를 생기게 한 다른 파일(커밋 훅 범위를 정할 때 본다) */
  related?: string[];
  /** 이번 변경(diff)에서 나온 문제. 이 변경이 만든 것이다 */
  fromChange?: boolean;
  /** `stale-ignore`로 끝낸 이유 */
  ignored?: string;
}

/** 규칙이 내는 문제. 세기는 엔진이 설정에서 붙인다 */
export type Raw = Omit<Finding, "severity" | "key" | "rule"> & { kind: string };

export interface Doc {
  file: string;
  text: string;
  header: Header;
  /** 머리말 규칙에서 빼는 파일(진입점·지시 파일) */
  excluded: boolean;
}

export interface Context {
  snap: Snapshot;
  config: Config;
  topics?: Topics;
  docs: Doc[];
  /** 이번 변경. 커밋 훅은 스테이징한 것, PR은 기준 뒤 전부, 그냥 check는 커밋 안 한 것 */
  change: FileDiff[];
  t: (ko: string, en: string) => string;
}

export type Rule = (ctx: Context) => Raw[];

/** 메시지에 넣는 코드 조각 */
export const code = (s: string) => `\`${s}\``;
