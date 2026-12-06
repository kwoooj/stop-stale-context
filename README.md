<div align="center">

# stop-stale-context

**Keep AI agents from trusting outdated content in your repo —<br>by flagging it in the commit and PR that create it.**

[![check](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml/badge.svg)](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml)
[![npm](https://img.shields.io/npm/v/stop-stale-context.svg)](https://www.npmjs.com/package/stop-stale-context)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)

English · [한국어](README.ko.md)

[Why](#why) · [Results](#results) · [What it catches](#what-it-catches) · [Getting started](#getting-started) · [Commands](#commands) · [Limits](#limits)

</div>

- **Flags it in the commit and PR.** Rules flag old values left elsewhere in the commit that changes them. Sentences that go wrong in other words, because a flow or a decision changed, go to an agent when you open a PR ([`stale review`](#checking-a-pr-with-an-agent-stale-review-optional)).
- **Looks at docs, code and config together.** Leftover old values, finished plans, options nothing turns on.
- **The tool never calls an LLM.** Checks are rules, so no cost and the same result every time. For what rules can't find, it prints prompts for your agent ([`stale audit`](#finding-what-already-piled-up-stale-audit), `stale review`).

## How it works

A README lists the default search timeout in its environment variable table.

```markdown
| Name | Default | Meaning |
| --- | --- | --- |
| SEARCH_TIMEOUT_SECONDS | 10 | Search time limit (seconds) |
```

Change that default from 10 to 30 in code and commit, and the commit stops at the old 10 left in the table.

```console
$ git commit -m "Raise default search timeout to 30"
stale: files in this commit: 0 failing · 1 warning → fix them (or give warnings a reason)
! README.md:7  old value SEARCH_TIMEOUT_SECONDS = 10 is left here (src/config.ts changed it to 30)
    → if it is the same fact, fix it in this change; if not, stale-ignore with a reason  leftover-value
```

<sub>The long line is wrapped before `→` for reading. The real output is one line.</sub>

Fix the README table in the same commit, or, if the value means something else, write one line saying why. The command is `stale`.

## Why

People know "this doc is old" and skip it. Agents don't. They read everything in the repo as current fact. If the README above isn't fixed, an agent asked about the search timeout may read the table and answer 10 seconds.

Agents get things wrong when these are left around:

- Plans that are already done, results measured long ago
- An old value left elsewhere because only some places were updated
- Options left switched off, config values no code reads

Once they pile up, they are hard to find. So this tool flags them **in the commit and PR that create them**, and has them cleaned up in that same change.

## Results

We cleaned up two repos with this tool and asked an AI agent the same questions 20 times before and after.

| | Research repo<br><sub>where this tool was built · 122 docs</sub> | Team project repo<br><sub>6 people · 89 docs</sub> |
| --- | :---: | :---: |
| **Wrong answers from trusting old content** | **5 → 0** | **1 → 0** |
| Tokens on that question (median) | 170k → 149k (−12%) | 146k → 107k (−27%) |
| Tokens over all 20 runs | 2.53M → 2.56M (about the same) | 2.52M → 2.28M (−9%) |
| What was cleaned up | Docs outside records 72 → 42, lines −46% | 36 stale lines fixed |

> [!NOTE]
> **The solid result**: wrong answers from trusting old content went to 0 in both repos.<br>
> **Treat tokens as a hint only**: the same question swung a lot between runs. One question unrelated to the cleanup went up 38%.

<details>
<summary>How we measured</summary>

- Agent: Claude Code Sonnet, read-only. 4 questions × 5 runs, 20 runs per repo. The right answers were fixed before asking.
- In the research repo, 3 runs still mixed in the old tool after the first cleanup. We fixed one more spot in the README and re-measured only that question.
- Stale sentences that had already piled up were found by having an agent read the docs and code directly. The prompt `stale audit` prints is a cleaned-up version of that prompt. In the team repo, 32 of 39 candidates were right and 5 were wrong; 2 were left for the team to judge. Two runs overlapped on less than half their candidates, so we ran it twice and merged. It took 4.7M tokens in the research repo and 21M in the team repo.
- Both cleanups were done by one person. There are no results from a team using it together yet.

</details>

### Replaying past merges

We ran 0.1.0 again on 800 past merges of the team repo, one by one. For 40 random merges, an agent found the doc lines each merge made wrong, and we checked whether the rules flagged them in that merge.

| | Result |
| --- | :---: |
| Lines made wrong (found by the agent) that the rules flagged | **0 / 18** |
| Rule warnings that were right (100 random ones) | 6 (2 unclear) |
| Agent findings another agent confirmed with evidence lines | 14 / 18 |
| `stale review` on the same 40 merges: lines reported that were right | **9 / 9** |
| `stale review`: merges that made docs wrong it flagged / false alarms on the other 32 | 8 / 8 · 0 |

> [!NOTE]
> The lines went wrong because of changes to flows, deployment decisions and response shapes. Rules only see a `NAME = value` that changed, so we added `stale review` to hand PR checks to an agent.<br>
> Most wrong rule warnings were the same text meaning something else (JSX `className`, the same number in another item). 0.1.1 skips JSX attribute lines and divider lines: on the same merges warnings went from 381 to 292, all 6 right ones stayed, and right ones in the checked sample rose only from 6% to 9%. `stale review` doesn't find every wrong line in a merge (9 of the 14 confirmed ones in one run, 11 in two). Two runs on the 8 merges agreed on 6 of 12 lines, so run it twice. It used about 34k tokens per merge.<br>
> We then changed the prompt to keep looking after the first match and to read tables and text diagrams. On 16 of the merges (8 with wrong lines, 8 without) one run found 10 of the 14 plus 1 new one, 11 of the 15 lines it reported were right, and it reported nothing on the 8 clean merges. The 4 wrong ones were already wrong before the merge. Rows above are from the first prompt.<br>
> A team member then tried to check 15 of these judgments by hand and could not confirm any with confidence. Most lines were written by others months earlier, and nobody remembered what they meant. That is why the check runs in the PR, while the author still knows.

## What it catches

| Target | Rule | Catches |
| --- | --- | --- |
| Docs | `header` | A doc without a role and topic |
| Docs | `finished-doc` | A finished plan or record left where current docs live |
| Docs | `one-main` | Two or more current docs for one topic, or no main doc |
| Docs | `stale-result` | A record or result doc with no base commit, or whose code changed after it |
| Docs, code, config | `leftover-value` | A value, name or path changed in this change but left in other docs, code, comments or config |
| Code, config | `dead-option` | An option nothing turns on, or only tests/experiments turn on (`.ts`, `.py`); a config value no code reads |
| Ignore lines | `ignore-reason` | An ignore without a reason, with an unknown rule name, or that no longer matches anything |

What it misses is under [Limits](#limits).

<details>
<summary>Sample output: <code>stale check</code> on an example repo seeded with old content (excerpt)</summary>

```console
stale: 8 failing · 12 warnings → fix them (or give warnings a reason)
✗ docs/no-header.md:1  no header (role, topic) → add a `---` block with role and topic at the top (stale explain header)  header
✗ docs/plans/old-plan.md:4  finished plan (status: done) left among current docs → move a short summary to the records folder (docs/records/) or delete it  finished-doc
! config/app.json:3  no code reads the setting retryLimit → delete it, or add the code that reads it  dead-option
! docs/operations/ci-notes.md:3  topic operations/ci already has a current document (docs/operations/ci.md) → merge into the main document and link to it (or stale-ignore with a reason)  one-main
! docs/records/old-result.md:2  result document without a base commit → write the commit the result was measured at as base  stale-result
```

The example repo is `tests/fixtures/dirty`. A few lines were picked from the real output (`--lang en`).

</details>

## Getting started

> [!NOTE]
> Requires Node 24 or later.

**1. Install**

```sh
npm install -g stop-stale-context   # the stale command works in any folder
```

**2. Turn it on in trial mode in your repo** (reports only, blocks nothing)

```sh
stale init --trial --lang en
stale check
```

`init` creates the config (`.stale.yml`), the topic list (`topics.yml`), a commit hook, and CI config for PR checks. It picks GitHub Actions or GitLab CI from the remote URL; add `--ci none` if you don't want CI. It never overwrites existing files. `--lang en` makes messages English (default `ko`).

**3. Set aside what's already there**

The first run shows every doc without a header (role, topic) as `✗`. That's expected. Put the current problems in a baseline file, and from then on only new problems are reported.

```sh
stale baseline
stale report --todo   # the problems you set aside; fix them over time
```

**4. Start blocking**

Remove `trial: true` from `.stale.yml`. From then on the commit hook blocks commits.

## Workflow

- **On commit**: the hook runs `stale check --staged`. It looks at the files changed in this commit and the problems this commit causes elsewhere (leftover old values, etc.). Old problems in files you didn't touch never block you.
- **On PR**: CI runs `stale check --base <base branch>`. Only problems this PR adds are blocked.
- **With agents**: `init` shows a few lines to add to AGENTS.md (or CLAUDE.md). The agent runs `stale check` when it finishes and fixes what it finds within the same task. The tool never edits or deletes files itself.

### Finding what already piled up: `stale audit`

The leftover-value check only runs in the commit that changes a value. Old values already left behind, and sentences that restate a fact in different words, are found once, when you adopt the tool, by an agent.

```sh
stale audit | claude -p   # with many docs, split it: --part 1/4, --part 2/4 …
```

- The agent reads the docs and code directly and returns a table of "stale line → evidence line (current code, or a later doc or commit)".
- The tool calls no LLM; it only prints the prompt. For other agents, paste the prompt in.
- It finds different things on each run, so run it twice and merge.
- Fix only what a person has confirmed by opening the evidence line.

### Checking a PR with an agent: `stale review` (optional)

Rules only see a `NAME = value` that changed. A change to a flow, a deployment decision or a response shape makes docs wrong in other words, and rules miss it. When you open a PR, hand the change to an agent:

```sh
stale review --base origin/main | claude -p
```

- The agent reads the diff and the docs at both points and returns a table of "doc line made wrong by this PR → evidence line at base and at head", or "none".
- The tool calls no LLM; it only prints the prompt. It is not added to CI: cost and API keys are the team's call.
- Only committed changes are reviewed. Results differ between runs, so run it twice and merge.
- Fix only what a person has confirmed by opening the doc line and both evidence lines.

## Commands

| Command | What it does |
| --- | --- |
| `stale check` | Checks the whole repo, including uncommitted changes |
| `stale check --staged` | For the commit hook. Files changed in this commit, and the problems this commit creates |
| `stale check --base origin/main` | For CI. Only problems this PR adds on top of the base branch |
| `stale check --trial` | Reports only, blocks nothing |
| `stale baseline` | Puts current problems in `.stale-baseline.json`. Does nothing if the file exists |
| `stale baseline --prune` | Removes fixed items from the baseline |
| `stale report --todo` | Lists the old problems left in the baseline |
| `stale explain [<rule>]` | What a rule blocks, with examples and how to fix |
| `stale audit [--part 1/4]` | Prints a prompt for an agent to find stale sentences already in the repo |
| `stale review [--base <rev>]` | Prints a prompt for an agent to find doc sentences this PR made wrong. Default base: `origin/main`, else `HEAD~1` |
| `stale init [--trial] [--ci github\|gitlab\|both\|none]` | Creates config, topic list, commit hook and CI |

Add `--lang en` to any command for English, or set `lang: en` in `.stale.yml`.

Output is one line per problem. Both `✗` (fail) and `!` (warning) block commits and merges. Fix it, or write why you're keeping it. Failures are usually things to fix; warnings sometimes mean something else, so you write a reason and move on.

## What to write in docs

Put a role and topic at the top of each doc. Entry docs like README (including translations like `README.ko.md`) and AGENTS.md are skipped.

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
| `current` | Current fact. One per topic is the main doc |
| `plan` | A plan. When `done` or `dropped`, move it to the records folder or delete it |
| `record` | A record of past work. Lives in the records folder. If it has a header, write `base` (the base commit) |
| `compare` | Experiment or measurement results. With `base` or `covers`, you're warned when the covered code changes afterwards |
| `view` | A table of contents or summary of other docs. Can't be a topic's main doc |

- Docs in a records folder need no header; they count as records. List records folders in `records` in `.stale.yml` (default `docs/records/`).
- In `topics.yml`, list one main doc per topic. Write about a topic only in its main doc and link to it from elsewhere.

```yaml
# .stale.yml
records: [docs/log/, docs/record/]

# topics.yml
operations:
  ci: docs/operations/ci.md
```

Change rule severity under `rules:` in `.stale.yml` with `fail | warn | off`.

## Keeping something as is

If a hit is wrong or intentional, write a one-line reason on that line or the line above. An ignore without a reason is blocked too.

```markdown
<!-- stale-ignore leftover-value: this 10 seconds is a different limit -->
```

```ts
// stale-ignore dead-option: turned on by a deploy environment variable
canary?: boolean;
```

For a whole file, write `stale-ignore-file <rule>: reason`. In Markdown it must be outside code blocks; in code, inside a comment.

## Limits

- **Rules miss most real stale lines.** In the replay they flagged 0 of 18, and the leftover-value warnings were mostly wrong (6 of 98 right). Turn it on with `--trial` first and look at the warnings before blocking.
- **The name has to be on the same line.** The commit check treats a value as old only when the code name (or a word in it, like `timeout`) is on the same line as the old value. A sentence like "searches time out after 10 seconds" is not found. Use [`stale audit`](#finding-what-already-piled-up-stale-audit) for those.
- **Only literal assignments in code.** It reads lines like `NAME = value`, not defaults given through environment variables like `process.env.X ?? 10`.
- **The option check reads only `.ts`, `.mts`, `.cts` and `.py`.** Not `.tsx` or `.js`. Options turned on by positional arguments (`f(path, True)`) are wrongly reported as never turned on.
- **Not caught yet**: code for removed features, comment values that never matched the code (an old value left in a comment by the commit that changes it *is* caught), broken links.
- **Commented-out and unused code** already have good tools, so we didn't build our own. `init --ci github|gitlab` adds knip (TypeScript) and Ruff `ERA001` and vulture (Python) to CI as report-only. None of these catch commented-out TypeScript code.
- **No per-commit LLM judgment.** When we tried it, only 17–27% of its warnings were right.

<details>
<summary>How the checks decide</summary>

**`leftover-value`**
- Looks for values, code names and paths changed in a doc that are left elsewhere.
- When `NAME = value` changes in code or config (yml, json, .env), only places where the name, or a word in it (4+ letters, not common words like `config`, `value`, `max`; e.g. `timeout`), is on the same line as the old value count as old values.
- Values found in more than 20 places are too common and are not reported. Test files and change-history lines in docs are skipped.

**`dead-option`**
- Three things count as options:
  - Optional boolean fields of types whose names end in words like `Options`, `Config`, `Settings`, `Flags`, `Features`, `Params`, `Args` (`name?: boolean`, Python `name: bool = False`)
  - Function arguments `def f(name=False)`
  - Constants like `const NAME = false`, `NAME = False`
- What counts as turning it on: named arguments (`f(name=True)`, `{ name: true }`), assignment (`obj.name = true`), command-line flags (`--name`), lines that pass a value straight through (`name: args.name`).
- Skipped: boolean fields of ordinary data types, fields that are on unless set (`name !== false`, `name ?? true`), fields with "on by default" or `@default true` nearby.
- Config values are read only from `config.json|yml|yaml`, `settings.json|yml|yaml`, json and yml under `config/`, and `.env.example` (change with `configFiles` in `.stale.yml`). `$` keys like `$schema` and tool settings in dot folders (`.claude/`, `.vscode/`) are skipped.

</details>

## Development

```sh
pnpm install
pnpm check   # typecheck + lint + build + test + stale check on this repo
```

`tests/fixtures/dirty` is an example repo seeded with old content; `tests/fixtures/clean` is one that should have no problems. Tests tag both repos `v1` before running.

## Contributing

Issues and PRs are welcome. For wrong or missed hits, include the flagged line and the evidence line; that makes it quick to fix. PRs must pass `pnpm check`.

## License

[MIT](LICENSE)
