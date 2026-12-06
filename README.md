# stop-stale-context

AI 에이전트는 레포에 남은 글을 지금 사실로 믿는다. 끝난 계획 문서, 옛 측정 결과, 값이 바뀐 뒤에도 옛 값을 적은 문서, 꺼진 채 남은 옵션을 읽고 틀린다. 이 도구는 그런 찌꺼기가 **생기는 그 커밋·PR에서** 알려 주고, 끝내야 커밋·머지되게 한다. LLM 없이 규칙만 쓴다.

명령 이름은 `stale`이다.

## 언제 무엇을 하나

1. **처음 한 번**(`stale init`): 설정(`.stale.yml`), 주제 목록 초안(`topics.yml`), 커밋 훅, CI 작업을 깐다. 이미 있는 찌꺼기는 `stale baseline`으로 묶어 두고 막지 않는다. 팀은 `stale init --trial`(막지 않고 보여 주기만)로 먼저 써 본다.
2. **커밋할 때**: 커밋 훅이 `stale check --staged`를 돌려 **이 커밋이 고친 파일에서 생긴 문제만** 커밋 전에 막는다. 다른 파일의 옛 문제로는 막지 않는다.
3. **PR을 올릴 때**: CI가 최신 기준 브랜치에 합친 상태에서 `stale check --base <기준>`을 돌려 **이 PR이 새로 만든 문제만** 막는다. 머지 뒤 기준 브랜치 검사는 보여 주기만 한다.

에이전트는 작업을 끝낼 때 `stale check`를 돌린다(`init`이 AGENTS.md에 넣을 줄을 보여 준다). 파일을 자동으로 지우지는 않는다.

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `stale check` | 레포 전체(작업 트리). 커밋 안 한 변경에서 바꾼 값도 본다 |
| `stale check --staged` | 커밋 훅. 이 커밋이 고친 파일의 문제와 이 커밋이 만든 문제 |
| `stale check --base origin/main` | CI. 기준 위에서 이 PR이 새로 만든 문제만 |
| `stale check --trial` | 보여 주기만 하고 막지 않는다(`.stale.yml`의 `trial: true`와 같다) |
| `stale baseline` | 지금 문제를 기준 파일(`.stale-baseline.json`)에 묶는다. 이미 있으면 만들지 않는다 |
| `stale baseline --prune` | 고쳐서 없어진 항목을 기준 파일에서 지운다(줄이기만 한다) |
| `stale report --todo` | 기준 파일에 남은 옛 문제 목록(정리용) |
| `stale explain [<규칙>]` | 규칙 설명: 무엇을 막나, 걸리는 예, 고치는 법 |
| `stale init [--trial] [--ci github\|gitlab\|both\|none]` | 설정·주제 목록·커밋 훅·CI를 깐다. 있는 파일은 덮어쓰지 않는다 |

출력은 문제 하나에 한 줄이다: `기호 위치  무엇 → 할 일  규칙이름`. `✗`는 고쳐야 끝나는 실패, `!`는 고치거나 이유를 적으면 끝나는 경고다.

## 문서 머리말과 주제 목록

문서마다 맨 위에 역할과 주제를 적는다. README·AGENTS.md 같은 진입점은 빼고 본다.

기록 폴더 안 문서는 머리말이 없어도 된다. role: record로 보고 topic도 묻지 않는다. 기록은 고치지 않는 문서라, 이미 쌓인 기록에 머리말을 붙이게 하지 않는다. 머리말이 있으면 적힌 값(`base` 등)은 그대로 읽는다. 기록 폴더는 `.stale.yml`에 여러 개 줄 수 있다(기본값 `docs/records/`).

```yaml
records: [docs/log/, docs/review/, docs/record/]
```

```yaml
---
role: current | plan | record | compare | view
topic: operations/ci        # topics.yml에 있는 <분류>/<주제>
status: active | done | dropped   # plan만
base: <커밋>                # 기록·결과 문서만
covers: [src/search.ts]     # 결과가 다루는 코드(선택)
---
```

역할은 다섯 가지다.

- `current`: 지금 사실을 적는 문서. 주제마다 하나가 메인이다.
- `plan`: 계획서. `status`가 `done`·`dropped`가 되면 기록 폴더로 옮기거나 지운다.
- `record`: 지난 일의 기록. 고치지 않고 기록 폴더에 둔다.
- `compare`: 실험·비교·측정 결과처럼 어느 시점의 코드를 보고 쓴 문서. `base`(그때 커밋)를 적고, `covers`의 코드가 그 뒤에 바뀌면 경고한다.
- `view`: 다른 문서를 모아 보여 주는 문서(목차, 요약판). 사실의 원본이 아니라 주제의 메인이 되지 않는다.

`topics.yml`은 분류 아래 주제, 주제마다 메인(현행) 문서 하나를 둔다. 같은 주제는 메인 문서에 적고 다른 곳에는 링크만 둔다.

```yaml
operations:
  ci: docs/operations/ci.md
getting-started:
  setup: README.md
```

## 첫 판 규칙

| 규칙 | 막는 것 | 기본 |
| --- | --- | --- |
| `header` | 역할(role)·주제(topic)를 모르는 문서 | 실패 |
| `finished-doc` | 끝난 계획·기록 문서가 기록 폴더 밖, 현행 자리에 남음 | 실패 |
| `one-main` | 한 주제에 현행 문서가 둘 이상, 없는 메인 문서 | 경고 |
| `stale-result` | 결과 문서에 기준 커밋이 없음, 다룬 코드가 그 뒤에 바뀜 | 경고 |
| `leftover-value` | 이번 변경이 바꾼 값·이름·경로가 다른 문서·주석·설정에 남음 | 경고 |
| `ignore-reason` | 이유 없는 예외, 없는 규칙, 더 이상 걸리지 않는 예외 | 실패 |
| `dead-option` | 켜는 곳이 없거나 테스트·실험에서만 켜는 옵션, 코드가 안 읽는 설정 값(TS·Python) | 경고 |

세기는 `.stale.yml`의 `rules:`에서 `fail | warn | off`로 바꾼다. 주석 처리한 코드와 아무도 안 쓰는 코드는 기존 도구(Ruff `ERA001`, vulture, knip)가 잘 잡아서, `init`이 CI에 켜 주기만 한다.

## 경고는 만든 변경에서 끝낸다

실패와 경고의 차이는 막느냐가 아니라 끝내는 방법이다. 실패는 고쳐야 끝나고, 경고는 고치거나 그대로 둘 이유를 그 줄이나 바로 위 줄에 한 줄 적으면 끝난다.

```markdown
<!-- stale-ignore leftover-value: 여기 10초는 다른 제한이다 -->
```

```ts
// stale-ignore dead-option: 배포 환경 변수로 켠다
canary?: boolean;
```

파일 전체는 `stale-ignore-file <규칙>: 이유`로 적는다. 마크다운은 코드 블록 밖, 코드는 주석 안에 적어야 예외로 읽는다.

## 써 본 결과

두 레포에 처음 한 번 정리(이 도구의 규칙 + 에이전트가 문서와 코드를 직접 읽고 낡은 문장을 찾는 조사 두 회 + 사람 확인)를 하고, 정리 전후로 같은 질문을 헤드리스 Claude Code(Sonnet, 읽기 도구만)에 5회씩 물었다. 질문과 채점은 돌리기 전에 정했다.

- 이 도구를 만든 연구 레포(MD 122개): 기록 폴더 밖 문서 72 → 42개, 그 줄 수 −46%. "이 도구는 지금 어떻게 막나"에 옛 방식만 답한 회 5/5 → 0/5. 나머지 질문 3개는 전후 모두 맞음, 토큰은 그대로
- 6명 팀 프로젝트 레포(MD 89개): 머리말 없는 문서 71 → 0, 조사 후보 39개 중 사람이 맞다고 본 32개(86%)와 함께 36곳을 고침. 질문 4개 맞음 19/20 → 20/20, 토큰 −9%(틀렸던 질문은 −32%)
- 조사는 두 회가 겹친 것이 2/10, 16/39로 크게 흔들려 두 번 돌려 합쳤다. 토큰은 문서 양에 따라 약 470만~2,100만이 들었다
- 둘 다 혼자 정리한 결과다. 팀이 이 규칙으로 함께 쓴 결과는 아직 없다

## 한계

- `leftover-value`는 글자 그대로 같은 값·이름만 찾는다. 같은 결정을 다른 말로 다시 적은 문장은 찾지 못한다. 그래서 "같은 주제는 메인 문서에만 적고 링크한다"는 약속(`one-main`)으로 생기지 않게 한다.
- 코드에서 `이름 = 값`을 바꾼 것은 그 이름이나 이름의 단어(예: `timeout`)가 같은 줄에 있는 곳만 옛 값으로 본다.
- `dead-option`이 옵션으로 보는 것은 셋이다.
  - 이름이 `Options`·`Opts`·`Config`·`Settings`·`Flags`·`Features`·`Toggles`·`Params`·`Args`·`Prefs` 따위로 끝나는 interface·type·class의 선택 불 칸(`name?: boolean`, Python `name: bool = False`)
  - 함수 인자 `def f(name=False)`
  - `const NAME = false`·`NAME = False` 상수

  일반 데이터 타입의 불 칸, 읽는 곳이 `name !== false`·`name ?? true`처럼 값이 없으면 켜지는 칸, 정의 근처에 "기본 켬"·`@default true`가 적힌 칸은 보지 않는다. 설정 값 검사에서는 `$schema` 같은 `$` 키와 점 폴더(`.claude/`, `.vscode/`)의 도구 설정을 뺀다. 값을 넘겨받아 전하는 줄(`name: args.name`)은 켜는 길로 보고 알리지 않는다.
- `dead-option`은 이름을 붙여 넘기는 값(`f(name=True)`, `{ name: true }`)만 켜는 곳으로 본다. 위치로 넘기는 인자(`f(path, True)`, `f(path, args.flag)`)는 아직 보지 못해서, 그렇게 켜는 옵션은 켜는 곳이 없다고 잘못 알린다. 이때는 `stale-ignore dead-option: 이유`로 둔다.

## 개발

Node 24 이상, pnpm.

```sh
pnpm install
pnpm check   # 타입 검사 + lint + 빌드 + 테스트 + 이 레포 자신에 stale check
```

`tests/fixtures/`의 `dirty`는 찌꺼기를 일부러 넣은 예시 레포, `clean`은 깨끗한 예시 레포다. 둘 다 직접 만든 예시 데이터다.
