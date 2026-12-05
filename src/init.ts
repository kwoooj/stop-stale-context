// stale init: 다음 커밋에서 채운다
import type { Lang } from "./config.js";
import type { Git } from "./git.js";

export interface InitOptions {
  trial?: boolean;
  ci?: string;
  hookCommand?: string;
  lang?: Lang;
}

export function init(_git: Git, _opts: InitOptions = {}): number {
  console.error("stale init: not yet");
  return 2;
}
