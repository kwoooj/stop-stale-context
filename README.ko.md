<div align="center">

# stop-stale-context

**레포에 남은 옛 내용을 AI 에이전트가 지금 사실로 믿지 않게,<br>옛 내용이 생기는 그 커밋과 PR에서 알린다.**

[![check](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml/badge.svg)](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml)
[![npm](https://img.shields.io/npm/v/stop-stale-context.svg)](https://www.npmjs.com/package/stop-stale-context)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)

[English](README.md) · 한국어

[왜 필요한가](#왜-필요한가) · [써 본 결과](#써-본-결과) · [무엇을 잡나](#무엇을-잡나) · [시작하기](#시작하기) · [명령](#명령) · [한계](#한계)

</div>

- **커밋과 PR에서 알린다.** 규칙은 값을 바꾸는 그 커밋에서 다른 곳에 남은 옛 값을 알린다. 처리 흐름이나 결정이 바뀌어 다른 말로 틀려진 문장은 PR을 올릴 때 에이전트에게 맡긴다([`stale review`](#pr을-에이전트에게-검사받기-stale-review선택)).
- **문서·코드·설정을 함께 본다.** 남은 옛 값, 끝난 계획서, 아무도 켜지 않는 옵션까지.
- **도구는 LLM을 부르지 않는다.** 검사는 규칙이라 비용이 없고 결과가 늘 같다. 규칙이 못 찾는 것은 에이전트에게 넘길 지시문을 만든다([`stale audit`](#이미-쌓인-것-찾기-stale-audit), `stale review`).

## 이렇게 동작한다

README의 환경 변수 표에 검색 제한 시간 기본값이 적혀 있다.

```markdown
| 이름 | 기본값 | 뜻 |
| --- | --- | --- |
| SEARCH_TIMEOUT_SECONDS | 10 | 검색 제한 시간(초) |
```

코드에서 이 기본값을 10에서 30으로 바꾸고 커밋하면, 표에 남은 옛 값 10을 찾아 커밋을 멈춘다.

```console
$ git commit -m "검색 제한 시간 기본값 30으로"
stale: 이 커밋이 고친 파일: 막음 0 · 경고 1 → 고치거나 경고는 이유를 적어야 커밋·머지
! README.md:7  옛 값 SEARCH_TIMEOUT_SECONDS = 10이 남음(src/config.ts에서 30으로 바꿈)
    → 같은 사실이면 이 변경에서 함께 고친다. 글자만 같고 뜻이 다르면 stale-ignore에 이유를 적는다  leftover-value
```

<sub>긴 줄은 읽기 좋게 `→` 앞에서 나눴다. 실제 출력은 한 줄이다.</sub>

README 표도 같이 고치거나, 뜻이 다른 값이면 그 이유를 한 줄 적어야 커밋된다. 명령 이름은 `stale`이다.

## 왜 필요한가

사람은 "이 문서는 옛날 거"라고 알고 넘어간다. 에이전트는 모른다. 레포에 적힌 글을 다 지금 사실로 읽는다. 위 예에서 README를 고치지 않으면, 에이전트는 검색 제한 시간을 묻는 질문에 README 표를 보고 10초라고 답할 수 있다.

이런 것이 남아 있으면 틀린다.

- 이미 끝난 계획서, 옛날에 잰 결과
- 값을 바꾸면서 일부만 고쳐 다른 곳에 남은 옛 값
- 꺼진 채 남은 옵션, 아무 코드도 읽지 않는 설정 값

쌓인 뒤에는 찾기 어렵다. 그래서 **옛 내용이 생기는 커밋과 PR에서** 알리고 그 변경 안에서 정리하게 한다.

## 써 본 결과

레포 두 곳을 이 도구로 정리하고, 정리 전과 후에 AI 에이전트에게 같은 질문을 20번씩 했다.

| | 연구 레포<br><sub>이 도구를 만든 곳 · 문서 122개</sub> | 팀 프로젝트 레포<br><sub>6명 · 문서 89개</sub> |
| --- | :---: | :---: |
| **옛 내용을 믿고 틀린 답** | **5번 → 0번** | **1번 → 0번** |
| 그 질문에 쓴 토큰 (중앙값) | 17.0만 → 14.9만 (−12%) | 14.6만 → 10.7만 (−27%) |
| 20번 전체 토큰 | 253만 → 256만 (거의 그대로) | 252만 → 228만 (−9%) |
| 정리한 내용 | 기록 밖 문서 72 → 42개, 줄 수 −46% | 낡은 줄 36곳 고침 |

> [!NOTE]
> **확실한 결과**: 옛 내용을 믿고 틀린 답이 두 레포 모두 0번이 됐다.<br>
> **토큰은 참고만 한다**: 같은 질문도 실행마다 토큰이 크게 흔들렸다. 정리와 상관없는 질문이 38% 늘기도 했다.

<details>
<summary>어떻게 쟀나</summary>

- 에이전트: Claude Code Sonnet, 읽기만 허용. 질문 4개를 5번씩, 레포마다 20번 물었다. 정답은 묻기 전에 정해 두었다.
- 연구 레포는 처음 정리한 뒤에도 3번이 옛 도구를 섞어 답했다. README 한 곳을 더 고치고 그 질문만 다시 쟀다.
- 이미 쌓인 낡은 문장은 에이전트에게 문서와 코드를 직접 읽혀 찾았다. `stale audit`이 내는 지시문은 이때 쓴 지시문을 다듬은 것이다. 팀 레포에서는 후보 39개 중 32개가 맞고 5개가 틀렸다. 2개는 팀만 판단할 수 있어 보류했다. 두 번 돌리면 겹치는 후보가 절반도 안 돼서 두 번 돌려 합쳤다. 토큰은 연구 레포에서 470만, 팀 레포에서 2,100만이 들었다.
- 둘 다 혼자 정리한 결과다. 팀이 함께 쓴 결과는 아직 없다.

</details>

### 지난 머지에 다시 돌려 보기

팀 레포의 지난 머지 800개에 0.1.0을 하나씩 다시 돌렸다. 머지 40개를 무작위로 골라 에이전트가 그 머지 때문에 틀려진 문서 줄을 찾게 하고, 규칙이 그 머지에서 알렸는지 봤다.

| | 결과 |
| --- | :---: |
| 에이전트가 찾은 틀려진 줄 중 규칙이 알린 것 | **0 / 18** |
| 규칙 경고 중 맞은 것(무작위 100개) | 6개(모름 2개) |
| 에이전트가 찾은 줄 중 다른 에이전트가 근거 줄로 확인해 맞은 것 | 14 / 18 |
| 같은 머지 40개에 `stale review`: 낸 줄 중 맞은 것 | **9 / 9** |
| `stale review`: 문서를 틀리게 만든 머지 중 짚은 것 / 나머지 32개에서 헛알림 | 8 / 8 · 0 |

> [!NOTE]
> 틀려진 줄은 처리 흐름, 배포 결정, 응답 모양 같은 변경에서 생겼다. 규칙은 `이름 = 값`이 바뀐 것만 본다. 그래서 PR 검사를 에이전트에게 맡기는 `stale review`를 넣었다.<br>
> 틀린 규칙 경고는 대부분 같은 글자가 다른 뜻으로 쓰인 경우였다(JSX `className`, 다른 항목의 같은 숫자). 0.1.1은 JSX 속성 줄과 구분선을 값으로 보지 않는다. 같은 머지에서 경고가 381개에서 292개로 줄었고 맞은 6개는 모두 남았지만, 판정한 표본에서 맞은 비율은 6%에서 9%로 오른 정도다. `stale review`는 한 머지 안의 틀려진 줄을 다 찾지는 못한다(확인된 14개 중 한 번에 9개, 두 번 합쳐 11개). 8개 머지를 두 번 돌리면 12줄 중 6줄이 겹쳐서 두 번 돌려 합친다. 머지당 약 3.4만 토큰이 들었다.<br>
> 그 뒤 지시문을 "한 곳을 찾아도 멈추지 않는다, 표와 글자로 그린 그림도 본다"로 고쳤다. 머지 16개(틀려진 줄이 있는 8개, 없는 8개)에 한 번 돌리니 14개 중 10개와 새로 1개를 찾았고, 낸 15줄 중 11줄이 맞았고, 없는 8개에서는 아무것도 내지 않았다. 틀린 4줄은 머지 전부터 이미 틀렸던 줄이다. 위 표는 첫 지시문 결과다.<br>
> 그 뒤 팀원이 이 판정 중 15개를 직접 확인하려 했지만 확신을 갖고 확인한 것은 하나도 없었다. 대부분 다른 사람이 몇 달 전에 쓴 줄이라 무슨 뜻인지 기억하는 사람이 없었다. 그래서 검사는 쓴 사람이 아직 기억할 때, PR에서 한다.

## 무엇을 잡나

| 대상 | 규칙 | 잡는 것 |
| --- | --- | --- |
| 문서 | `header` | 역할(role)·주제(topic)를 적지 않은 문서 |
| 문서 | `finished-doc` | 끝난 계획서나 기록이 현행 문서 자리에 남음 |
| 문서 | `one-main` | 한 주제에 현행 문서가 둘 이상, 메인 문서가 없음 |
| 문서 | `stale-result` | 기록·결과 문서에 기준 커밋이 없음, 그 결과가 다룬 코드가 뒤에 바뀜 |
| 문서·코드·설정 | `leftover-value` | 이번 변경에서 바꾼 값·이름·경로가 다른 문서·코드·주석·설정에 남음 |
| 코드·설정 | `dead-option` | 켜는 곳이 없거나 테스트·실험에서만 켜는 옵션(`.ts`·`.py`), 아무 코드도 읽지 않는 설정 값 |
| 예외 줄 | `ignore-reason` | 이유 없는 예외, 없는 규칙 이름, 이제 걸리지 않는 예외 |

못 잡는 것은 [한계](#한계)에 모아 두었다.

<details>
<summary>예시 출력: 옛 내용을 일부러 넣은 예시 레포에서 <code>stale check</code> (일부)</summary>

```console
stale: 막음 8 · 경고 12 → 고치거나 경고는 이유를 적어야 커밋·머지
✗ docs/no-header.md:1  머리말(role·topic)이 없음 → 맨 위에 `---` 블록으로 role과 topic을 적는다(stale explain header)  header
✗ docs/plans/old-plan.md:4  끝난 계획(status: done)이 현행 자리에 있음 → 남길 결과만 줄여 기록 폴더(docs/records/)로 옮기거나 지운다  finished-doc
! config/app.json:3  설정 값 retryLimit을 읽는 코드가 없음 → 지우거나, 쓸 값이면 읽는 코드를 둔다  dead-option
! docs/operations/ci-notes.md:3  주제 operations/ci의 현행 문서가 이미 있음(docs/operations/ci.md) → 메인 문서에 합치고 여기서는 링크만 둔다(나눠 둘 이유가 있으면 stale-ignore)  one-main
! docs/records/old-result.md:2  결과 문서에 기준 커밋(base)이 없음 → 결과를 잰 커밋을 base에 적는다(그때 기준임을 알 수 있게)  stale-result
```

예시 레포는 `tests/fixtures/dirty`에 있다. 실제 출력에서 줄 몇 개를 골랐다.

</details>

## 시작하기

> [!NOTE]
> Node 24 이상이 필요하다.

**1. 설치한다**

```sh
npm install -g stop-stale-context   # 어느 폴더에서나 stale 명령을 쓴다
```

**2. 쓰려는 레포에서 시험 모드로 켠다** (알리기만 하고 막지 않는다)

```sh
stale init --trial
stale check
```

`init`은 설정(`.stale.yml`), 주제 목록(`topics.yml`), 커밋 훅, PR 검사용 CI 설정을 만든다. CI는 원격 주소를 보고 GitHub Actions나 GitLab CI를 고르고, 필요 없으면 `--ci none`을 붙인다. 이미 있는 파일은 덮어쓰지 않는다.

**3. 처음 나온 문제를 묶어 둔다**

처음 켜면 머리말(role·topic)이 없는 문서가 모두 `✗`로 나온다. 정상이다. 지금 있는 문제를 기준 파일에 묶어 두면, 그 뒤에 새로 생긴 문제만 알린다.

```sh
stale baseline
stale report --todo   # 묶어 둔 옛 문제 목록. 천천히 고친다
```

**4. 막기 시작한다**

`.stale.yml`에서 `trial: true`를 지운다. 이때부터 커밋 훅이 커밋을 막는다.

## 쓰는 흐름

- **커밋할 때**: 커밋 훅이 `stale check --staged`를 돌린다. 이 커밋에서 고친 파일과, 이 커밋 때문에 다른 파일에 생긴 문제(남은 옛 값 등)를 본다. 손대지 않은 파일의 옛 문제로는 막지 않는다.
- **PR을 올릴 때**: CI가 `stale check --base <기준 브랜치>`를 돌린다. 이 PR이 새로 만든 문제만 막는다.
- **에이전트와 함께**: `init`이 AGENTS.md(또는 CLAUDE.md)에 넣을 몇 줄을 보여 준다. 에이전트는 작업을 마칠 때 `stale check`를 돌리고, 걸린 것을 그 작업 안에서 고친다. 도구가 파일을 직접 고치거나 지우지는 않는다.

### 이미 쌓인 것 찾기: `stale audit`

남은 옛 값 검사는 값을 바꾸는 그 커밋에서만 돈다. 이미 쌓인 옛 값과, 같은 사실을 다른 말로 다시 쓴 문장은 도입할 때 한 번 에이전트에게 찾게 한다.

```sh
stale audit | claude -p   # 문서가 많으면 --part 1/4, --part 2/4 … 로 나눈다
```

- 에이전트가 문서와 코드를 직접 읽고 "낡은 줄 → 근거 줄(지금 코드, 또는 더 나중에 쓴 문서·커밋)" 표를 낸다.
- 도구는 LLM을 부르지 않고 지시문만 만든다. 다른 에이전트에는 지시문을 붙여 넣으면 된다.
- 돌릴 때마다 찾는 것이 달라서 두 번 돌려 합친다.
- 사람이 근거 줄을 열어 확인한 것만 고친다.

### PR을 에이전트에게 검사받기: `stale review`(선택)

규칙은 코드의 `이름 = 값`이 바뀐 것만 본다. 처리 흐름, 배포 결정, 응답 모양이 바뀌어 문서가 다른 말로 틀려지면 규칙은 놓친다. PR을 올릴 때 그 변경을 에이전트에게 넘긴다.

```sh
stale review --base origin/main | claude -p
```

- 에이전트가 diff와 두 시점의 문서를 읽고 "이 PR 때문에 틀려진 문서 줄 → base·head 근거 줄" 표를 낸다. 없으면 "없음"이다.
- 도구는 LLM을 부르지 않고 지시문만 만든다. CI에는 넣지 않는다. 비용과 API 키는 팀이 정한다.
- 커밋한 변경만 본다. 돌릴 때마다 결과가 달라서 두 번 돌려 합친다.
- 문서 줄과 두 근거 줄을 열어 사람이 확인한 것만 고친다.

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `stale check` | 레포 전체를 본다. 아직 커밋하지 않은 변경도 포함한다 |
| `stale check --staged` | 커밋 훅용. 이 커밋에서 고친 파일과 이 커밋이 만든 문제 |
| `stale check --base origin/main` | CI용. 기준 브랜치 위에서 이 PR이 새로 만든 문제만 |
| `stale check --trial` | 알리기만 하고 막지 않는다 |
| `stale baseline` | 지금 있는 문제를 `.stale-baseline.json`에 묶는다. 파일이 이미 있으면 만들지 않는다 |
| `stale baseline --prune` | 고쳐서 없어진 항목을 기준 파일에서 지운다 |
| `stale report --todo` | 기준 파일에 남은 옛 문제 목록 |
| `stale explain [<규칙>]` | 규칙이 무엇을 막는지, 걸리는 예와 고치는 법 |
| `stale audit [--part 1/4]` | 이미 쌓인 낡은 문장을 찾을 에이전트용 지시문을 낸다 |
| `stale review [--base <rev>]` | 이 PR 때문에 틀려진 문서 문장을 찾을 에이전트용 지시문을 낸다. 기본 base는 `origin/main`, 없으면 `HEAD~1` |
| `stale init [--trial] [--ci github\|gitlab\|both\|none]` | 설정·주제 목록·커밋 훅·CI를 만든다 |

출력은 문제 하나에 한 줄이다. `✗`(실패)와 `!`(경고) 모두 커밋과 머지를 막는다. 고치거나, 그대로 둘 이유를 적으면 끝난다. 실패는 대개 고칠 것이다. 경고는 뜻이 달라서 이유를 적고 넘어가는 경우가 있다.

## 문서에 적는 것

문서 맨 위에 역할과 주제를 적는다. README(번역본 `README.ko.md` 등 포함)와 AGENTS.md 같은 입구 문서는 빼고 본다.

```yaml
---
role: current           # current | plan | record | compare | view
topic: operations/ci    # topics.yml에 있는 <분류>/<주제>
status: active          # plan만: active | done | dropped
base: <커밋>            # 기록·결과 문서: 언제 기준인지
covers: [src/search.ts] # 결과 문서가 다룬 코드 (선택)
---
```

| 역할 | 뜻 |
| --- | --- |
| `current` | 지금 사실. 주제마다 하나가 메인이다 |
| `plan` | 계획서. `done`·`dropped`가 되면 기록 폴더로 옮기거나 지운다 |
| `record` | 지난 일의 기록. 기록 폴더에 둔다. 머리말이 있으면 `base`(기준 커밋)를 적는다 |
| `compare` | 실험·측정 결과. `base`나 `covers`를 적으면, 다룬 코드가 그 뒤에 바뀔 때 경고한다 |
| `view` | 다른 문서를 모아 보여 주는 목차·요약. 주제의 메인이 될 수 없다 |

- 기록 폴더 안 문서는 머리말이 없어도 된다. 기록으로 본다. 기록 폴더는 `.stale.yml`의 `records`에 적는다(기본 `docs/records/`).
- `topics.yml`에는 주제마다 메인 문서 하나를 적는다. 같은 주제는 메인 문서에만 쓰고, 다른 곳에서는 링크한다.

```yaml
# .stale.yml
records: [docs/log/, docs/record/]

# topics.yml
operations:
  ci: docs/operations/ci.md
```

규칙 세기는 `.stale.yml`의 `rules:`에서 `fail | warn | off`로 바꾼다.

## 그대로 둘 때

잘못 걸렸거나 일부러 둔 것이면, 그 줄이나 바로 위 줄에 이유를 한 줄 적는다. 이유가 없으면 그것도 막는다.

```markdown
<!-- stale-ignore leftover-value: 여기 10초는 다른 제한이다 -->
```

```ts
// stale-ignore dead-option: 배포 환경 변수로 켠다
canary?: boolean;
```

파일 전체는 `stale-ignore-file <규칙>: 이유`로 적는다. 마크다운에서는 코드 블록 밖에, 코드에서는 주석 안에 적어야 한다.

## 한계

- **규칙은 실제로 낡은 줄 대부분을 못 잡는다.** 재생에서 0/18이었고, 남은 옛 값 경고도 대부분 틀렸다(98개 중 6개 맞음). 처음에는 `--trial`로 켜서 경고를 본 뒤 막을지 정한다.
- **이름이 같은 줄에 있어야 찾는다.** 커밋 검사는 코드 이름(또는 `timeout`처럼 이름에 든 단어)이 옛 값과 같은 줄에 있을 때만 옛 값으로 본다. "검색 제한 시간은 10초다"처럼 우리말로만 쓴 문장은 못 찾는다. 이런 문장은 [`stale audit`](#이미-쌓인-것-찾기-stale-audit)으로 찾는다.
- **값을 바로 적은 코드만 본다.** `이름 = 값`처럼 적은 줄만 보고, `process.env.X ?? 10`처럼 환경 변수 기본값으로 준 값은 보지 않는다.
- **옵션 검사는 `.ts`·`.mts`·`.cts`·`.py`만 본다.** `.tsx`·`.js`는 보지 않는다. 위치로 넘기는 인자(`f(path, True)`)로 켜는 옵션은 켜는 곳이 없다고 잘못 알린다.
- **아직 못 잡는 것**: 없앤 기능의 코드, 원래부터 코드와 다른 주석 값(값을 바꾸는 커밋에서 주석에 남은 옛 값은 잡는다), 끊긴 링크.
- **주석 처리한 코드와 안 쓰는 코드**는 이미 잘 잡는 도구가 있어 직접 만들지 않았다. `init --ci github|gitlab`이 knip(TypeScript)과 Ruff `ERA001`·vulture(Python)를 CI에 알리기 전용으로 넣어 준다. TypeScript의 주석 처리한 코드는 이 도구들도 잡지 않는다.
- **커밋마다 LLM이 판단하는 방식은 넣지 않았다.** 써 보니 맞는 경고가 17~27%였다.

<details>
<summary>판정 기준 자세히</summary>

**`leftover-value`**
- 문서에서 고친 값·코드 이름·경로가 다른 곳에 남았는지 찾는다.
- 코드나 설정(yml·json·.env)에서 `이름 = 값`을 바꾸면, 그 이름이나 이름에 든 단어(4글자 이상, `config`·`value`·`max` 같은 흔한 말 제외, 예: `timeout`)가 옛 값과 같은 줄에 있는 곳만 옛 값으로 본다.
- 20곳보다 많이 나오는 흔한 값은 알리지 않는다. 테스트 파일과 문서의 변경 이력 줄은 보지 않는다.

**`dead-option`**
- 옵션으로 보는 것은 세 가지다.
  - 이름이 `Options`·`Config`·`Settings`·`Flags`·`Features`·`Params`·`Args` 같은 말로 끝나는 타입의 선택 불 칸(`name?: boolean`, Python `name: bool = False`)
  - 함수 인자 `def f(name=False)`
  - `const NAME = false`, `NAME = False` 같은 상수
- 켜는 곳으로 보는 것: 이름을 붙여 넘기는 값(`f(name=True)`, `{ name: true }`), 대입(`obj.name = true`), 명령 줄 플래그(`--name`), 값을 받아 그대로 넘기는 줄(`name: args.name`).
- 보지 않는 것: 일반 데이터 타입의 불 칸, 값이 없으면 켜지는 칸(`name !== false`, `name ?? true`), 근처에 "기본 켬"·`@default true`가 적힌 칸.
- 설정 값은 `config.json|yml|yaml`, `settings.json|yml|yaml`, `config/` 아래 json·yml, `.env.example`만 본다(`.stale.yml`의 `configFiles`로 바꾼다). `$schema` 같은 `$` 키와 점 폴더(`.claude/`, `.vscode/`)의 도구 설정은 뺀다.

</details>

## 개발

```sh
pnpm install
pnpm check   # 타입 검사 + lint + 빌드 + 테스트 + 이 레포에 stale check
```

`tests/fixtures/dirty`는 옛 내용을 일부러 넣은 예시 레포, `tests/fixtures/clean`은 문제가 없어야 하는 예시 레포다. 테스트는 두 레포에 `v1` 태그를 만든 뒤 돌린다.

## 기여

이슈와 PR을 환영한다. 잘못 걸린 경우나 놓친 경우는 걸린 줄과 근거 줄을 함께 적어 주면 빨리 고칠 수 있다. PR은 `pnpm check`를 통과해야 한다.

## 라이선스

[MIT](LICENSE)
