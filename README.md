<div align="center">

# stop-stale-context

**Keep AI agents from trusting outdated docs —<br>catch them in the commit and PR that make them stale.**

[![check](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml/badge.svg)](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml)
[![npm](https://img.shields.io/npm/v/stop-stale-context.svg)](https://www.npmjs.com/package/stop-stale-context)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)

English · [한국어](README.ko.md)

[Why](#why) · [How it works](#how-it-works) · [Results](#results) · [Getting started](#getting-started) · [Commands](#commands) · [Limits](#limits)

</div>

- **Catches stale content where it starts**: in the commit or PR that changes a fact but leaves the old one in docs, code or config.
- **Two layers.** Rules check every commit, for free and with the same result every time. An agent reviews each PR for facts restated in other words, which rules can't see.
- **The tool never calls an LLM.** It prints prompts for the agent you already use (`stale review | claude -p`).

## Why

People know a doc is old and skip it. Agents don't: they read everything in the repo as current fact. A finished plan, a result measured months ago, or a value updated in one place but not another becomes a wrong answer.

These pile up quietly. When a team member later tried to check months-old lines by hand, they couldn't say what most of them meant. So this tool flags stale content in the change that creates it, while the author still remembers.

## How it works

| When | Command | What happens |
| --- | --- | --- |
| Every commit | `stale check --staged` (commit hook) | Rules flag old values left elsewhere, finished plans among current docs, options nothing turns on |
| Every PR | `stale review \| claude -p` | An agent reads the diff and finds doc lines this PR made wrong, with evidence lines from before and after |
| Once, on adoption | `stale audit \| claude -p` | An agent reads all docs and code and finds what has already gone stale |

**Commit check.** Change a default from 10 to 30 in code, and the commit stops at the old 10 left in the README:

```console
$ git commit -m "Raise default search timeout to 30"
stale: files in this commit: 0 failing · 1 warning → fix them (or give warnings a reason)
! README.md:7  old value SEARCH_TIMEOUT_SECONDS = 10 is left here (src/config.ts changed it to 30)
    → if it is the same fact, fix it in this change; if not, stale-ignore with a reason  leftover-value
```

<sub>Wrapped before `→` for reading. The real output is one line.</sub>

**PR check.** Rules only see a `NAME = value` that changed. When a flow, a deployment decision or a response shape changes, docs go wrong in other words. `stale review` hands that to an agent. It answers with one table, or "none":

```text
| doc:line | wrong sentence | evidence (base) | evidence (head) | what disagrees |
```

## Results

Measured on a 6-person team project, and on this tool's own research repo for the cleanup.

| | Result |
| --- | :---: |
| Agent's wrong answers from trusting old content, before → after cleanup (20 runs each) | **1 → 0** (team repo) · **5 → 0** (this tool's research repo) |
| Stale lines `stale review` caught on past merges (14 confirmed) | **10** in one run, rules alone **0** |
| Lines `stale review` reported that were right | **73%** (11 of 15), rules alone 9% |
| False alarms on past merges that broke no docs | **0** |

<details>
<summary>How we measured</summary>

- **Cleanup**: an agent (Claude Code Sonnet, read-only) answered 4 questions × 5 runs before and after the cleanup; the right answers were fixed first. Stale lines already there were found with the `stale audit` prompt and fixed after a person checked them (team repo: 36 lines). Tokens on the same questions dropped 12–27% (median), but varied a lot between runs.
- **Past merges**: we went back through 800 merges of the team repo. For 40 random merges, an agent compared each merge's before and after and listed the doc lines it made wrong; a second agent re-checked each with the evidence lines, leaving 14. Then we ran the rules and `stale review` on the same merges.
- `stale review` numbers are for the current prompt, on the 8 merges with stale lines and 8 without. The first prompt, on all 40, reported 9 lines (all right) and flagged all 8 merges that broke docs, with no report on the other 32.
- Runs differ: two runs together caught 11 of the 14. It used about 34k tokens per merge.

</details>

## Getting started

Requires Node 24 or later.

```sh
npm install -g stop-stale-context
stale init --trial --lang en   # config, topic list, commit hook, CI; reports only
stale check
```

`init` never overwrites existing files. It picks GitHub Actions or GitLab CI from the remote URL (`--ci none` to skip) and shows a few lines to add to AGENTS.md or CLAUDE.md, so your agent runs `stale check` before finishing and `stale review` before opening a PR.

The first run reports every doc without a header. Set those aside, then start blocking:

```sh
stale baseline        # only new problems are reported from now on
stale report --todo   # what you set aside; fix it over time
```

Remove `trial: true` from `.stale.yml` to block commits. In CI, `stale check --base <branch>` blocks only problems the PR adds; old problems in files you didn't touch never block you.

## What it catches

| Target | Rule | Catches |
| --- | --- | --- |
| Docs | `header` | A doc without a role and topic |
| Docs | `finished-doc` | A finished plan or record left among current docs |
| Docs | `one-main` | Two or more current docs for one topic, or none |
| Docs | `stale-result` | A result doc with no base commit, or whose code changed after it |
| Docs, code, config | `leftover-value` | A value, name or path changed in this change but left elsewhere |
| Code, config | `dead-option` | An option nothing turns on (or only tests do); a config value no code reads |
| Ignore lines | `ignore-reason` | An ignore without a reason, or one that no longer matches anything |

`✗` (fail) and `!` (warning) both block. Fix it, or write why you're keeping it.

<details>
<summary>Sample output on an example repo with old content</summary>

```console
stale: 8 failing · 12 warnings → fix them (or give warnings a reason)
✗ docs/no-header.md:1  no header (role, topic) → add a `---` block with role and topic at the top (stale explain header)  header
✗ docs/plans/old-plan.md:4  finished plan (status: done) left among current docs → move a short summary to the records folder (docs/records/) or delete it  finished-doc
! config/app.json:3  no code reads the setting retryLimit → delete it, or add the code that reads it  dead-option
! docs/operations/ci-notes.md:3  topic operations/ci already has a current document (docs/operations/ci.md) → merge into the main document and link to it (or stale-ignore with a reason)  one-main
! docs/records/old-result.md:2  result document without a base commit → write the commit the result was measured at as base  stale-result
```

A few lines from `tests/fixtures/dirty` (`--lang en`).

</details>

## Commands

| Command | What it does |
| --- | --- |
| `stale check` | Checks the whole repo, including uncommitted changes |
| `stale check --staged` | Commit hook: files in this commit and the problems it creates elsewhere |
| `stale check --base origin/main` | CI: only problems this PR adds |
| `stale check --trial` | Reports only, blocks nothing |
| `stale review [--base <rev>]` | Prompt for an agent to find doc lines this PR made wrong (default base `origin/main`) |
| `stale audit [--part 1/4]` | Prompt for an agent to find stale lines already in the repo |
| `stale baseline [--prune]` | Sets current problems aside in `.stale-baseline.json` (`--prune` drops fixed ones) |
| `stale report --todo` | Lists the problems set aside |
| `stale explain [<rule>]` | What a rule blocks, with examples |
| `stale init [--trial] [--ci github\|gitlab\|both\|none]` | Creates config, topic list, commit hook and CI |

Add `--lang en` to any command, or set `lang: en` in `.stale.yml`.

For `stale review` and `stale audit`: commit first, run twice and merge (results differ between runs), and fix only what a person confirmed by opening the evidence lines. They are not added to CI; cost and API keys are the team's call.

## Writing docs

Put a role and topic at the top of each doc. README (and translations), AGENTS.md and docs in a records folder need none.

```yaml
---
role: current           # current | plan | record | compare | view
topic: operations/ci    # <group>/<topic> from topics.yml
status: active          # plans only: active | done | dropped
base: <commit>          # records and results: as of when
covers: [src/search.ts] # code a result doc is about (optional)
---
```

| Role | Meaning |
| --- | --- |
| `current` | Current fact. One main doc per topic |
| `plan` | A plan. When `done` or `dropped`, move it to the records folder or delete it |
| `record` | Past work. Lives in the records folder (`records` in `.stale.yml`, default `docs/records/`) |
| `compare` | Experiment or measurement results. With `base` or `covers`, you're warned when that code changes |
| `view` | A table of contents or summary. Can't be a topic's main doc |

`topics.yml` lists one main doc per topic. Write a fact in its main doc and link to it elsewhere. Change rule severity under `rules:` in `.stale.yml` (`fail | warn | off`).

To keep a hit, write a one-line reason on that line or the line above (`stale-ignore-file <rule>: reason` for a whole file):

```markdown
<!-- stale-ignore leftover-value: a different limit that happens to be 10 -->
```

## Limits

- **Rules need the name on the same line.** An old value counts only when its code name (or a word in it, like `timeout`) is on the same line, and only literal `NAME = value` lines are read. Facts restated in other words are for `stale review` and `stale audit`.
- **`stale review` varies between runs** and costs about 34k tokens per PR. So far it has been measured on one repo's past merges.
- **The option check reads `.ts`, `.mts`, `.cts` and `.py` only.** Options turned on by positional arguments are reported as never turned on.
- **Not caught yet**: code for removed features, broken links. For commented-out and unused code, `init --ci` adds knip (TypeScript) and Ruff `ERA001` and vulture (Python) as report-only.

<details>
<summary>How the rules decide</summary>

**`leftover-value`**
- Values, code names and paths changed in a doc that are left elsewhere.
- When `NAME = value` changes in code or config (yml, json, .env), only places where the name or a word in it (4+ letters, not common words like `config`, `value`, `max`) is on the same line as the old value count.
- Values found in more than 20 places are too common and skipped, as are test files, change-history lines, JSX attribute lines in `.tsx`/`.jsx`, and values with no letters or digits.

**`dead-option`**
- Options: optional boolean fields of types named like `Options`, `Config`, `Settings`, `Flags`, `Features`, `Params`, `Args`; function arguments `def f(name=False)`; constants like `const NAME = false`.
- Turned on by: named arguments (`f(name=True)`, `{ name: true }`), assignment, command-line flags (`--name`), values passed straight through (`name: args.name`).
- Skipped: ordinary data types, fields on unless set (`name ?? true`), fields marked "on by default" or `@default true`.
- Config values are read from `config.*`, `settings.*`, json and yml under `config/`, and `.env.example` (`configFiles` in `.stale.yml`).

</details>

## Development

```sh
pnpm install
pnpm check   # typecheck + lint + build + test + stale check on this repo
```

`tests/fixtures/dirty` is an example repo with old content; `tests/fixtures/clean` should have no problems.

## Contributing

Issues and PRs are welcome. For a wrong or missed hit, include the flagged line and the evidence line. PRs must pass `pnpm check`.

## License

[MIT](LICENSE)
