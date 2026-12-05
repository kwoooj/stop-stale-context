import type { SearchOptions } from "./options.js";

export const SEARCH_TIMEOUT_SECONDS = 10;

export function search(q: string, opts: SearchOptions = {}, cfg = { timeout: 5 }) {
  return { q, opts, timeout: cfg.timeout };
}

export const run = (q: string) => search(q, { fuzzy: true });
