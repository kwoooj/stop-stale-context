export interface RunOptions {
  factSearch?: boolean;
}

export function runAll(q: string, opts: RunOptions = {}) {
  return opts.factSearch !== false ? q : "";
}
