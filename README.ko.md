<div align="center">

# stop-stale-context

**AI 에이전트가 낡은 문서를 지금 사실로 믿지 않게,<br>문서가 낡는 그 커밋과 PR에서 잡는다.**

[![check](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml/badge.svg)](https://github.com/kwoooj/stop-stale-context/actions/workflows/check.yml)
[![npm](https://img.shields.io/npm/v/stop-stale-context.svg)](https://www.npmjs.com/package/stop-stale-context)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![node >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)

[English](README.md) · 한국어

[왜 필요한가](#왜-필요한가) · [동작 방식](#동작-방식) · [결과](#결과) · [시작하기](#시작하기) · [명령](#명령) · [한계](#한계)

</div>

- **낡은 내용이 생기는 순간에 잡는다.** 사실 하나를 바꾸면서 문서·코드·설정에 옛 내용을 남긴 그 커밋이나 PR에서 알린다.
- **두 겹으로 본다.** 커밋마다 도는 규칙은 비용이 없고 결과가 늘 같다. PR마다 도는 에이전트는 규칙이 못 보는 것, 다른 말로 적힌 사실까지 찾는다.
- **도구는 LLM을 부르지 않는다.** 이미 쓰는 에이전트에게 넘길 지시문만 만든다(`stale review | claude -p`).

## 왜 필요한가

사람은 오래된 문서인 줄 알고 넘어가지만 에이전트는 레포에 적힌 글을 모두 지금 사실로 읽는다. 끝난 계획서, 몇 달 전에 잰 결과, 한 곳만 고치고 다른 곳에 남은 옛 값이 그대로 틀린 답이 된다.

이런 것은 티 나지 않게 쌓인다. 몇 달 지난 줄을 팀원이 나중에 하나씩 확인해 보니 대부분은 무슨 뜻인지 말하지 못했다. 그래서 이 도구는 쓴 사람이 아직 기억할 때, 낡은 내용이 생기는 그 변경에서 알린다.

## 동작 방식

| 언제 | 명령 | 하는 일 |
| --- | --- | --- |
| 커밋마다 | `stale check --staged` (커밋 훅) | 다른 곳에 남은 옛 값, 현행 자리에 남은 끝난 계획서, 아무도 켜지 않는 옵션을 규칙으로 찾는다 |
| PR마다 | `stale review \| claude -p` | 에이전트가 diff를 읽고 이 PR 때문에 틀려진 문서 줄을 머지 전후 근거 줄과 함께 찾는다 |
| 처음 한 번 | `stale audit \| claude -p` | 에이전트가 문서와 코드를 모두 읽고 이미 낡은 것을 찾는다 |

**커밋 검사.** 코드에서 기본값을 10에서 30으로 바꾸면 README에 남은 옛 값 10에서 커밋이 멈춘다.

```console
$ git commit -m "검색 제한 시간 기본값 30으로"
stale: 이 커밋이 고친 파일: 막음 0 · 경고 1 → 고치거나 경고는 이유를 적어야 커밋·머지
! README.md:7  옛 값 SEARCH_TIMEOUT_SECONDS = 10이 남음(src/config.ts에서 30으로 바꿈)
    → 같은 사실이면 이 변경에서 함께 고친다. 글자만 같고 뜻이 다르면 stale-ignore에 이유를 적는다  leftover-value
```

<sub>읽기 좋게 `→` 앞에서 줄을 나눴다. 실제 출력은 한 줄이다.</sub>

**PR 검사.** 규칙은 `이름 = 값`이 바뀐 것만 보는데, 처리 흐름이나 배포 결정, 응답 모양이 바뀌면 문서는 다른 말로 틀려진다. `stale review`는 이런 변경을 에이전트에게 맡긴다. 답은 표 하나, 없으면 "없음"이다.

```text
| 문서:줄 | 틀려진 문장 | 근거(base) | 근거(head) | 어긋나는 점 |
```

## 결과

6명이 함께 쓰는 팀 프로젝트에서 쟀다. 정리 효과는 이 도구를 만든 연구 레포에서도 확인했다.

| | 결과 |
| --- | :---: |
| 정리 전 → 후, 옛 내용을 믿고 틀린 에이전트 답(각 20회) | **1 → 0** (팀 레포) · **5 → 0** (연구 레포) |
| 지난 머지에서 `stale review`가 잡은 낡은 줄(확인된 14개 중) | 한 번에 **10개**, 규칙만으로는 **0개** |
| `stale review`가 낸 줄 중 맞은 것 | **73%** (15개 중 11개), 규칙만으로는 9% |
| 문서를 틀리게 만들지 않은 머지에서 헛알림 | **0** |

<details>
<summary>잰 방법</summary>

- **정리 효과**: 에이전트(Claude Code Sonnet, 읽기 전용)에게 질문 4개를 5번씩, 정리 전과 후에 물었다. 정답은 묻기 전에 정했다. 이미 쌓인 낡은 줄은 `stale audit` 지시문으로 찾고 사람이 확인한 뒤 고쳤다(팀 레포 36줄). 같은 질문에 쓴 토큰은 중앙값으로 12~27% 줄었지만 회차마다 차이가 컸다.
- **지난 머지**: 팀 레포의 머지 800개를 되짚었다. 무작위로 고른 40개마다 에이전트가 머지 전후를 비교해 그 머지가 틀리게 만든 문서 줄을 찾았다. 다른 에이전트가 근거 줄로 다시 확인해 14개가 남았다. 같은 머지에 규칙과 `stale review`를 돌렸다.
- `stale review` 숫자는 지금 지시문으로, 낡은 줄이 생긴 머지 8개와 없는 머지 8개에서 쟀다. 첫 지시문으로 40개 전부에 돌렸을 때는 9줄을 냈는데 모두 맞았다. 문서를 틀리게 만든 머지 8개를 모두 짚었고 나머지 32개에서는 아무것도 내지 않았다.
- 돌릴 때마다 결과가 조금씩 다르다. 두 번 합치면 14개 중 11개를 잡았다. 머지 하나에 약 3.4만 토큰이 들었다.

</details>

## 시작하기

Node 24 이상이 필요하다.

```sh
npm install -g stop-stale-context
stale init --trial   # 설정, 주제 목록, 커밋 훅, CI를 만든다. 알리기만 한다
stale check
```

`init`은 있는 파일을 덮어쓰지 않는다. 원격 주소를 보고 GitHub Actions나 GitLab CI를 고르고(넣지 않으려면 `--ci none`) AGENTS.md나 CLAUDE.md에 넣을 몇 줄을 보여 준다. 그 줄이 있으면 에이전트가 일을 마칠 때 `stale check`를, PR을 올리기 전에 `stale review`를 돌린다.

처음 돌리면 머리말 없는 문서가 모두 나오는데, 이건 따로 빼 두고 막기 시작한다.

```sh
stale baseline        # 이제부터는 새로 생긴 문제만 알린다
stale report --todo   # 빼 둔 문제. 시간 날 때 고친다
```

`.stale.yml`에서 `trial: true`를 지우면 커밋을 막는다. CI의 `stale check --base <브랜치>`는 그 PR이 더한 문제만 막는다. 건드리지 않은 파일의 옛 문제로 막히는 일은 없다.

## 무엇을 잡나

| 대상 | 규칙 | 잡는 것 |
| --- | --- | --- |
| 문서 | `header` | 역할(role)·주제(topic)가 없는 문서 |
| 문서 | `finished-doc` | 현행 자리에 남은 끝난 계획서나 기록 |
| 문서 | `one-main` | 한 주제의 현행 문서가 둘 이상이거나 하나도 없음 |
| 문서 | `stale-result` | 기준 커밋이 없는 결과 문서, 그 뒤에 코드가 바뀐 결과 문서 |
| 문서·코드·설정 | `leftover-value` | 이 변경에서 바꾼 값·이름·경로가 다른 곳에 남음 |
| 코드·설정 | `dead-option` | 아무도 켜지 않는(테스트만 켜는) 옵션, 읽는 코드가 없는 설정 값 |
| 무시 줄 | `ignore-reason` | 이유가 없거나 더는 걸리는 것이 없는 무시 |

`✗`(막음)와 `!`(경고) 모두 커밋을 막는다. 고치거나, 그대로 두는 이유를 적는다.

<details>
<summary>예시 출력: 옛 내용을 넣어 둔 예시 레포</summary>

```console
stale: 막음 8 · 경고 12 → 고치거나 경고는 이유를 적어야 커밋·머지
✗ docs/no-header.md:1  머리말(role·topic)이 없음 → 맨 위에 `---` 블록으로 role과 topic을 적는다(stale explain header)  header
✗ docs/plans/old-plan.md:4  끝난 계획(status: done)이 현행 자리에 있음 → 남길 결과만 줄여 기록 폴더(docs/records/)로 옮기거나 지운다  finished-doc
! config/app.json:3  설정 값 retryLimit을 읽는 코드가 없음 → 지우거나, 쓸 값이면 읽는 코드를 둔다  dead-option
! docs/operations/ci-notes.md:3  주제 operations/ci의 현행 문서가 이미 있음(docs/operations/ci.md) → 메인 문서에 합치고 여기서는 링크만 둔다(나눠 둘 이유가 있으면 stale-ignore)  one-main
! docs/records/old-result.md:2  결과 문서에 기준 커밋(base)이 없음 → 결과를 잰 커밋을 base에 적는다(그때 기준임을 알 수 있게)  stale-result
```

`tests/fixtures/dirty`의 출력에서 몇 줄을 골랐다.

</details>

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `stale check` | 레포 전체를 본다. 커밋하지 않은 변경도 포함 |
| `stale check --staged` | 커밋 훅용. 이 커밋의 파일과, 이 커밋이 다른 곳에 만든 문제 |
| `stale check --base origin/main` | CI용. 이 PR이 더한 문제만 |
| `stale check --trial` | 알리기만 하고 막지 않는다 |
| `stale review [--base <rev>]` | 이 PR 때문에 틀려진 문서 줄을 찾게 하는 지시문(기본 base `origin/main`) |
| `stale audit [--part 1/4]` | 이미 낡은 줄을 찾게 하는 지시문 |
| `stale baseline [--prune]` | 지금 있는 문제를 `.stale-baseline.json`에 빼 둔다(`--prune`은 고친 것을 지운다) |
| `stale report --todo` | 빼 둔 문제 목록 |
| `stale explain [<규칙>]` | 규칙이 무엇을 막는지 예시와 함께 |
| `stale init [--trial] [--ci github\|gitlab\|both\|none]` | 설정, 주제 목록, 커밋 훅, CI를 만든다 |

영어로 보려면 명령에 `--lang en`을 붙이거나 `.stale.yml`에 `lang: en`을 적는다.

`stale review`와 `stale audit`은 먼저 커밋하고 돌린다. 돌릴 때마다 결과가 달라 두 번 돌려 합치고 근거 줄을 열어 사람이 확인한 것만 고친다. 비용과 API 키는 팀이 정할 일이라 CI에는 넣지 않았다.

## 문서에 적는 것

문서마다 맨 위에 역할과 주제를 적는다. README(번역본 포함), AGENTS.md, 기록 폴더 안 문서는 적지 않아도 된다.

```yaml
---
role: current           # current | plan | record | compare | view
topic: operations/ci    # topics.yml의 <분류>/<주제>
status: active          # 계획서만: active | done | dropped
base: <커밋>            # 기록·결과: 언제 기준인지
covers: [src/search.ts] # 결과 문서가 다루는 코드(선택)
---
```

| 역할 | 뜻 |
| --- | --- |
| `current` | 지금 사실. 주제마다 메인 문서 하나 |
| `plan` | 계획. `done`이나 `dropped`가 되면 기록 폴더로 옮기거나 지운다 |
| `record` | 지난 일의 기록. 기록 폴더에 둔다(`.stale.yml`의 `records`, 기본 `docs/records/`) |
| `compare` | 실험·측정 결과. `base`나 `covers`를 적으면 그 코드가 바뀔 때 알린다 |
| `view` | 다른 문서의 목차나 요약. 주제의 메인 문서가 될 수 없다 |

`topics.yml`에는 주제마다 메인 문서를 하나 적는다. 사실은 메인 문서에만 쓰고 다른 곳에서는 링크한다. 규칙 강도는 `.stale.yml`의 `rules:`에서 `fail | warn | off`로 바꾼다.

걸린 것을 그대로 두려면 그 줄이나 바로 윗줄에 이유를 한 줄 적는다(파일 전체는 `stale-ignore-file <규칙>: 이유`).

```markdown
<!-- stale-ignore leftover-value: 이 10초는 다른 제한 -->
```

## 한계

- **규칙은 이름이 같은 줄에 있어야 찾는다.** 코드 이름(또는 `timeout`처럼 이름에 든 단어)이 옛 값과 같은 줄에 있을 때만 옛 값으로 본다. 코드는 `이름 = 값`으로 바로 적은 줄만 읽는다. 다른 말로 적힌 사실은 `stale review`와 `stale audit`이 맡는다.
- **`stale review`는 돌릴 때마다 결과가 다르다.** PR 하나에 약 3.4만 토큰이 든다. 지금까지는 한 레포의 지난 머지로만 쟀다.
- **옵션 검사는 `.ts`·`.mts`·`.cts`·`.py`만 읽는다.** 위치 인자로 켜는 옵션은 켜는 곳이 없다고 잘못 알린다.
- **아직 못 잡는 것**: 없앤 기능의 코드, 끊긴 링크. 주석 처리한 코드와 안 쓰는 코드는 `init --ci`가 knip(TypeScript), Ruff `ERA001`·vulture(Python)를 알리기 전용으로 넣어 준다.

<details>
<summary>규칙이 판단하는 기준</summary>

**`leftover-value`**
- 문서에서 바꾼 값·코드 이름·경로가 다른 곳에 남았는지 본다.
- 코드나 설정(yml, json, .env)에서 `이름 = 값`이 바뀌면 이름이나 이름에 든 단어(4글자 이상, `config`·`value`·`max` 같은 흔한 말 제외)가 옛 값과 같은 줄에 있는 곳만 옛 값으로 본다.
- 20곳 넘게 나오는 값은 너무 흔해서 알리지 않는다. 테스트 파일, 변경 이력 줄, `.tsx`·`.jsx`의 JSX 속성 줄, 글자나 숫자가 없는 값도 뺀다.

**`dead-option`**
- 옵션으로 보는 것: 이름이 `Options`·`Config`·`Settings`·`Flags`·`Features`·`Params`·`Args` 같은 말로 끝나는 타입의 선택 boolean 필드, 함수 인자 `def f(name=False)`, `const NAME = false` 같은 상수.
- 켜는 것으로 보는 것: 이름 붙인 인자(`f(name=True)`, `{ name: true }`), 대입, 명령줄 플래그(`--name`), 값을 그대로 넘기는 줄(`name: args.name`).
- 빼는 것: 보통 데이터 타입, 따로 끄지 않으면 켜진 필드(`name ?? true`), "기본으로 켜짐"이나 `@default true`가 붙은 필드.
- 설정 값은 `config.*`, `settings.*`, `config/` 아래 json·yml, `.env.example`에서만 읽는다(`.stale.yml`의 `configFiles`).

</details>

## 개발

```sh
pnpm install
pnpm check   # 타입 검사 + lint + 빌드 + 테스트 + 이 레포에 stale check
```

`tests/fixtures/dirty`는 옛 내용을 넣어 둔 예시 레포, `tests/fixtures/clean`은 문제가 없어야 하는 예시 레포다.

## 기여

이슈와 PR을 환영한다. 잘못 걸리거나 놓친 것은 걸린 줄과 근거 줄을 같이 적어 주면 빨리 고칠 수 있다. PR은 `pnpm check`를 통과해야 한다.

## 라이선스

[MIT](LICENSE)
