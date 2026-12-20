# 워치독 명령 — 인자·입력 꼴·출력 예

모든 명령은 `node scripts/<명령>.mjs …` 로 이 스킬 폴더 기준 경로에서 부른다. Node 18 이상이면 따로 설치할 것이 없다. "아니오" 는 출력이 `없음`·`[]` 가 아니거나 종료 코드가 1 인 것이다(명령마다 아래 "종료 코드").

## 명령 표

점검 한 번 2 에서 돌리는 명령과 그 명령이 내는 후보, 그 후보를 판정하는 점검표 항목이다. 낸 줄은 후보다 — 내용물과 대조해 판정한다. 결과 줄 근거로 쓸 때는 명령 뒤에 그 출력 한 구절을 따옴표로 옮긴다 — `end` 는 명령만 적은 근거를 받지 않는다. 예: `` `stale-rows.mjs plans/x/plan.md --prs prs.json` → "B: 상태칸이 'CI 대기' 인데 #101 MERGED" `` · `` `pytest tests/api` → "3 passed" ``.

| 명령 | 내는 후보 | 항목 |
| --- | --- | --- |
| `ready-rows.mjs <plan.md>` | 선행이 모두 끝나 띄울 수 있는 줄 | 나4 |
| `order-rows.mjs <plan.md> [--chain] --workers --prs` | 핵심 경로 앞 줄의 기다림·일꾼·열린 PR, ★ 쌓아 시작 가능·핵심 경로 일꾼 없음(push·병합·대기열 줄은 빼고), ★ 핵심 막힘(사람 한 걸음을 기다리는 핵심 줄과 뒤에서 기다리는 줄 수) | 나4·가4 |
| `stale-rows.mjs <plan.md> [--prs]` | 상태칸과 실제 PR 이 어긋난 줄, 조건 없이 대기인 줄, 같은 id 둘·빈 상태칸·없는 id 를 가리키는 `→ id`, 칸 수가 틀린 줄 | 가6 |
| `stale-context.mjs --dir <계획 폴더> [--prs] [--file <초안>] [--since <시각>]` | 닫힌 PR 을 기다린다는 `지금:` 줄·머리, 끝난 과업을 가리키는 `지금:`, 바뀐 결정을 인용하는 지시 줄, 결정이 다룬 "정할 것" 줄과 그것을 다시 묻는 초안, 방향 줄이 빠진 일꾼 카드, 지난 점검 뒤 늘어난 기록 문서 줄(`기록 문서 자람`) | 가6·가5 |
| `deferred-rows.mjs diff --plan <plan.md> --base <커밋> <폴더…>` · `text --plan <plan.md> --file <PR 본문·보고>` | 할 일로 미뤘는데(남음·나중·다음 PR·후속·범위 밖·later·follow-up) 줄 표시가 없는 글 | 가6 |
| `wait-rows.mjs <plan.md>` | 대기 조건이 풀린 줄, 다시 볼 조건이 없는 대기 줄 | 나3 |
| `worker-rows.mjs <plan.md> --workers [--idle-minutes]` | 줄 없는 일꾼, 일꾼이 도는데 대기·끝남인 줄, 활동이 멈춘 일꾼, 활동 시각이 없는 일꾼(화면 대조) | 나3 |
| `progress.mjs <plan.md> [--since 40] [--job-outputs <무늬>] [--fix-prs 3]` | 순진척(닫음·새 줄·남은 줄 변화), 핵심 줄이 같은 상태로 머문 시간, 0 아닌 종료로 끝난 대기열 실행, 고침 PR 이 문턱 이상 쌓였는데 끝나지 않은 줄 | 나3 |
| `resources.mjs --for launch\|heavy` | 띄우기(메모리)·무거운 실행(CPU·메모리) 여유 | 나1·나2 |
| `verify-cost.mjs …` | 같은 트리로 통과했는데 다시 돈 관문, 넓은 검증을 시키는 지시서 줄, 같은 명령을 돌리라·돌리지 말라는 지시서 모순, 손으로 돌린 넓은 검사 | 나2·가5 |
| `check-session.mjs turns` | 물음 뒤 첫 답 전에 도구를 부른 턴 | 가3 |
| `check-session.mjs read` · `begin` | 작업 세션이 물음으로 턴을 끝낸 글(`[물음]`), 할 일로 미루는 글(`[미룸]`), 사용자 대기 꼴의 지금 줄(`멈춤 후보`) | 나6·가6·가4 |
| `git status --porcelain` · 일꾼 목록 | 남은 임시 파일·작업 공간 변경·끝났는데 열린 세션 | 나7 |

## 같이 쓰는 입력

**계획 표** — work-context 계획 폴더 `plan.md` 의 과업 표. 머리 칸 이름으로 선행(`선행`·`의존`)·상태(`상태`) 칸을 찾고, 두 칸이 없는 표(미룬 일·위험 목록 같은 표)는 넘긴다. 머리 이름을 못 알아보는 다섯 칸 이상 표는 넷째 칸을 선행, 다섯째 칸을 상태로 읽는다. 첫 칸이 id 인 줄만 읽는다. 선행 칸에 적힌 다른 줄 id 가 선행이다. 상태칸은 `끝남`·`진행`·`대기`·`다음`·`막힘`·`확인 필요` 로 시작한다(`버림` 은 stale-rows 가 넘긴다). 칸이 머리보다 모자란 줄은 죽지 않고 stale-rows 가 `칸 수가 머리와 다름` 으로 낸다.

```
| id | 무엇 | 맡는 쪽 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| A | 스키마 나누기 | 일꾼 | — | 끝남 — 병합 |
| B | API 옮기기 | 일꾼 | A | 진행 — #101 CI 대기 |
| C | 화면 옮기기 | 일꾼 | B | 대기 |

순서: A → B → C

## 대기 확인
- C: `gh run list --workflow ci.yml --branch main --limit 1 --json conclusion -q '.[0].conclusion' | grep -qx success`
```

- `순서:` 로 시작하는 줄 — 핵심 경로. 표에 있는 id 만 순서대로 읽는다(order-rows).
- `## 대기 확인` 절 — 줄마다 `- <id>: ` 뒤에 백틱으로 감싼 명령, 또는 `- <id>: 사람`. 다음 `## ` 제목에서 끝난다(wait-rows·stale-rows).

**일꾼 목록** — 범용 JSON 배열 `[{name,state,lastActivityAt}]`. `state` 가 `ready`·`running` 인 일꾼만 끝나지 않은 일꾼으로 본다. `lastActivityAt` 은 ISO 시각이다. 없거나 `null` 이면 `worker-rows` 가 "활동 시각 없음 — 화면 대조" 를 낸다(멈춤을 잴 수 없으니 일꾼 화면을 본다). 일꾼 이름은 소문자로 줄 id 와 같거나 `<줄 id>-…` 로 시작해야 그 줄과 이어진다. 둘 이상 맞으면 가장 긴 id 를 고른다(`jdg-e-9-fix` → `JDG-E-9`, `b-impl` → `B`).

```sh
# tmux 세션마다 일꾼 하나
tmux list-sessions -F '#{session_name} #{session_activity}' \
  | jq -R -s '[split("\n")[] | select(length > 0) | split(" ") | {name: .[0], state: "running", lastActivityAt: (.[1] | tonumber | todate)}]' > workers.json
# Orca 일꾼 — 이름은 worktree 폴더 이름, 마지막 활동은 프로젝트가 채운다(예: worktree 최근 커밋 시각)
orca orchestration worker-list --json \
  | jq '[.result.workers[] | {name: (.workspace | split("/") | last), state}]' > workers.json
```

**PR 목록** — `[{number,state}]`, `state` 는 `OPEN`·`MERGED`·`CLOSED`. `--prs` 를 주지 않으면 stale-rows·stale-context 는 `gh pr list --state all --limit 2000 --json number,state` 를 스스로 부른다. order-rows 는 `--prs` 가 없으면 PR 을 보지 않는다.

```sh
# GitHub
gh pr list --state all --limit 2000 --json number,state > prs.json
# GitLab — iid 를 번호로, 상태를 대문자 꼴로
glab mr list --all --output json \
  | jq '[.[] | {number: .iid, state: ({"opened": "OPEN", "merged": "MERGED", "closed": "CLOSED", "locked": "OPEN"}[.state])}]' > prs.json
```

## ready-rows — 띄울 수 있는 줄

- 인자: `<plan.md>`
- 출력: 끝나지 않은 줄마다 JSON 한 항목. `[{"id":"B","state":"대기","deps":"A","openDeps":"","ready":true}, …]`
- 종료 코드: 늘 0. `ready: true` 인데 상태가 `진행` 이 아닌 줄이 "아니오" 다.
- 프로젝트가 채울 것: 없음.

## stale-rows — 표가 지금과 맞나

- 인자: `<plan.md> [--prs <json>]`
- 잡는 것: 상태칸 `#번호`(세 자리~다섯 자리) 뒤 글이 PR 실제 상태와 어긋남(MERGED 인데 "CI 대기", OPEN 인데 "병합", CLOSED) · 선행이 모두 끝났는데 `대기`·`다음` 이고 조건(`…때`·`뒤(dN)`)도 `## 대기 확인` 줄도 없음 · "`X 뒤`" 를 기다리는데 X 가 끝남 · 끝난 줄을 할 일처럼 적음 · 표 꼴(칸 수가 머리와 다름, 같은 id 줄 둘, 빈 상태칸, 무엇·상태칸의 `→ id` 가 표에 없는 id 를 가리킴 — 표에 있는 id 와 머리글이 같고 숫자가 든 것만).
- 출력 예: `B: #101 는 MERGED 인데 상태칸이 "CI 대기"` · `C: 선행 A·B 모두 끝남인데 "대기"` · `X-5: 같은 id 줄이 둘 — 7·9번 줄` · `X-6: 줄 없음(X-5 에서 가리킴)`. 걸린 것이 없으면 `없음`.
- 종료 코드: 늘 0. 출력이 `없음` 이 아니면 "아니오" 다.
- 프로젝트가 채울 것: GitLab 이면 `--prs` 파일.

## wait-rows — 대기 조건이 풀렸나

- 인자: `<plan.md> [--timeout <초, 기본 30>]`
- 보는 줄: 상태칸이 `대기` 로 시작하고 선행이 모두 끝난 줄. 확인 줄이 명령이면 `sh -c` 로 명령을 부른 자리(작업 폴더)에서 돌려, 0 으로 끝나면 풀림이다. `사람` 줄과 0 이 아닌 명령은 내지 않는다.
- 출력 예: `B: 대기 조건 풀림 — success`(명령 출력 첫 줄) · `C: 표 밖을 기다리는데 대기 확인 줄이 없음`. 없으면 `없음`.
- 종료 코드: 낸 줄이 있으면 1.
- 프로젝트가 채울 것: 줄마다 확인 명령. 예: GitHub Actions 러너는 위 `gh run list … | grep -qx success`, GitLab 은 `glab api 'projects/:id/pipelines?ref=main&per_page=1' | jq -e '.[0].status == "success"'`, 배포 대기는 `curl -fsS <주소>/healthz`.

## worker-rows — 줄 없는·멈춘 일꾼

- 인자: `<plan.md> --workers <json> [--idle-minutes 120] [--open-states ready,running] [--now <ISO 시각>]`
- 일꾼 이름은 줄 id 로 시작한다고 보고 가장 긴 id 로 잇는다. id 뒤에는 `-`·`_` 같은 구분자가 오거나, 숫자로 끝나는 id 면 글자 하나가 붙어도 된다(`w2a`·`w2b-impl` → `W2`).
- 출력 예: `other-task: 진행 줄 없음` · `B: 일꾼 b-impl 이 도는데 상태칸이 "대기"` · `c-fix: 줄 C 는 끝남인데 일꾼이 남음` · `d-impl: 활동이 멈춤 · 마지막 활동 180분 전` · `e-run: 활동 시각 없음 — 일꾼 화면을 대조한다(못 보면 확인 불가)`. 없으면 `없음`.
- 종료 코드: 낸 줄이 있으면 1.
- 프로젝트가 채울 것: 일꾼 목록 변환 명령, 멈춤 기준 분.

## order-rows — 핵심 경로가 움직이나

- 인자: `<plan.md> [--chain A,B,C] [--workers <json>] [--prs <json>] [--min-free 30] [--waiting-pattern <정규식>]`. `--chain` 이 없으면 `순서:` 줄을 읽는다.
- 움직이는 줄: 상태칸이 `--waiting-pattern`(기본 `push|병합 감시|구현 끝|확인 끝|대기열|job`)에 맞는 줄. 일꾼이 없어도 핵심 경로가 움직이는 것으로 보고, 그 줄에는 ★ 쌓아 시작을 내지 않는다.
- 사람 대기 줄: `## 대기 확인` 이 `사람` 이거나 상태칸이 `확인 필요` 로 시작하는 줄. 띄울 일이 아니라 ★ 쌓아 시작·일꾼 없음 ★ 은 내지 않지만 숨기지 않는다 — 핵심 경로에서 선행이 모두 끝난 사람 대기 줄마다 `★ 핵심 막힘 · <줄> · 사람 몫 · 뒤에서 N줄 기다림`(N 은 그 줄을 선행으로 부르는 끝나지 않은 줄 수)을 낸다. 사람 몫이라는 출처와 다시 알렸는지는 기록과 대조해 판정한다(점검표 나4·가4).
- 출력: 첫 줄은 자원·일꾼 요약, 그 뒤 끝나지 않은 핵심 경로 앞 세 줄.

```
CPU 유휴 67% · 메모리 여유 47% · 핵심 경로 일꾼 있음 · 곁가지 일꾼 docs-sweep
B: 진행 — #101 CI 대기 | 기다림 없음 | 일꾼 b-impl | 열린 PR #101
C: 대기 | 기다림 B | 일꾼 없음 | ★ 앞 PR 열림 — 쌓아 시작 가능
```

```
CPU 유휴 70% · 메모리 여유 55% · 핵심 경로 일꾼 있음 · 곁가지 일꾼 docs-sweep
B: 대기 — 스테이징 적용 명령을 사람이 친다 | 기다림 없음 | 일꾼 없음 | 사람 대기
C: 대기 | 기다림 B | 일꾼 없음
★ 핵심 막힘 · B · 사람 몫 · 뒤에서 2줄 기다림
```

- ★ 세 가지: 움직이는·사람 대기 줄이 아니고 일꾼 없는 줄의 열린 선행이 모두 열린 PR 을 가짐(쌓아 시작 가능) · 핵심 경로에 일꾼도 움직이는 줄도 사람 대기 줄도 없는데 메모리 여유가 기준 안(`★ 핵심 경로에 일꾼이 없고 띄울 메모리가 남는다`) · 핵심 막힘(위). 일꾼 띄우기는 메모리만 본다(`resources --for launch` 와 같음).
- `순서:` 줄에 끝난 id 가 남았으면 `순서 줄의 끝난 id 2개(A·B) — 순서 줄에서 빼 핵심 경로를 지금 것만 둔다` 를 낸다(★ 아님).
- 종료 코드: ★ 이 있으면 1.
- 프로젝트가 채울 것: 핵심 경로, 일꾼 목록·PR 목록 변환 명령, 자원 기준값.

## resources — 띄울 자원이 남나

- 인자: `[--for launch|heavy] [--min-idle 30] [--min-free 30]`(퍼센트). `launch`(일꾼 띄우기)는 메모리 여유만, `heavy`(기본 — 전체 시험·DB·브라우저·평가)는 CPU 유휴와 메모리 여유를 함께 본다. CPU 유휴율은 1초 동안 모든 코어의 유휴 시간으로 잰다. 메모리 여유는 Linux 는 `/proc/meminfo` 의 `MemAvailable`, macOS 는 `memory_pressure` 의 여유 퍼센트로 잰다. load average 는 쓰지 않는다.
- 출력 예: `무거운 실행 · CPU 유휴 67% · 메모리 여유 47%` · `띄우기 · CPU 유휴 4% · 메모리 여유 61%` · `무거운 실행 · CPU 유휴 12% · 메모리 여유 47% · 기준 미달`.
- 종료 코드: 기준 안이면 0, 미달이면 1. 대기열의 문으로 쓴다: `until node scripts/resources.mjs --for heavy; do sleep 60; done && <무거운 실행>`.
- 프로젝트가 채울 것: 기준값. 시험 일꾼이 코어를 다 쓰는 프로젝트(Jest·pytest-xdist 워커)는 `--min-idle` 을 높인다.

## stale-context — 주입 맥락이 낡았나·정한 것을 다시 묻나

- 인자: `--dir <계획 폴더>`(status.md·plan.md·inject.md·decisions.md·spec.md 를 그 안에서 찾음) 또는 `--status`·`--plan`·`--inject`·`--decisions`·`--spec` 하나씩, `[--prs <json>] [--file <초안>]… [--since <ISO 시각>]`. `--since` 는 지난 점검 시각이다 — 없으면 계획 폴더 저장소의 `<git-dir>/work-context/checker.json` 의 `at`(점검 세션이 `end` 로 적은 시각)을 쓰고, 그것도 없으면 기록 문서 자람 검사만 건너뛴다. 주지 않았거나 없는 파일에 걸린 검사만 건너뛴다 — 새 꼴 폴더(decisions.md 없음)도 그대로 넘긴다. `--file` 은 여러 번 줄 수 있다.
- 잡는 것:
  - 지금을 말하는 줄 — 새 꼴은 plan.md 의 `지금:` 줄, 옛 꼴은 status 머리(`지금 단계:`·`다음 한 가지:`·`점검:` 줄) — 을 `·` 로 나눈 마디마다, 같은 마디에 `대기`·`CI`·`진행`·`막힘`·`검토` 와 함께 적은 PR 이 MERGED·CLOSED. 다른 마디의 낱말과는 잇지 않고, `올림` 은 지난 일이라 보지 않는다.
  - `지금:` 줄 첫 구절(` — ` 앞)이 가리킨 과업이 모두 끝남. status 머리가 새 꼴(지금 단계 없음)인데 `지금:` 줄도 없음.
  - inject.md `## 지시` 절의 `- …(dN)` 줄이 인용한 dN 을 나중 결정이 바꿈. 결정 제목이 `## d9 · 2026-12-10 · d4 바꿈 — <제목>`(여럿이면 `d4·d6 바꿈`) 꼴일 때만 바꿈으로 읽는다. 새 꼴은 spec.md 결정 칸의 `- D5 settled: D3 바꿈 — …` 줄이 지시 줄의 `(D3)` 을 바꾼다.
  - 상태칸에 `정할 것`·`결정 필요`·`물을 것`·`답 필요` 가 든 줄을, 그 줄이 쓰인 날(`git blame`) 이후 결정 본문이 줄 id 로 다룸.
  - 새 꼴: 같은 상태칸 줄을 spec.md 결정 칸의 `- D<n> settled: …` 줄이 줄 id 로 다룸(날짜 비교 없이 settled 줄이면 다룬 것으로 본다).
  - `--file` 초안의 줄이 위에서 이미 정한 줄 id 를 다시 꺼냄.
  - 기록 문서 자람: spec.md·inject.md·plan.md(옛 꼴이면 decisions.md 도)의 빈 줄 아닌 줄 수가 지난 점검 시각 전 마지막 커밋보다 늘었다. 지금 파일은 커밋 안 한 변경까지 본다. 바뀐 줄을 `더함 <줄 번호>: …`·`뺌: …` 으로 함께 낸다(14줄까지) — 고쳐 쓴 줄은 `뺌`·`더함` 짝으로, 덧붙인 줄은 `더함` 만으로 나온다. 줄 수가 같으면(고쳐 쓰기만) 내지 않는다. 그 커밋에 없던 파일(지난 점검 뒤 새로 만든 파일)과 저장소 밖 파일은 세지 않는다. 덧붙임이 위반인지(뒤집힌 옛 줄이 남음·적지 않을 말)는 점검표 가5 로 가린다.
- 결정 제목은 `## dN · YYYY-MM-DD · <제목>` 꼴이어야 읽힌다. 제목 없이 `## dN · YYYY-MM-DD` 로만 적은 결정은 읽지 않는다.
- 출력 예: `상태 머리: #101 은 MERGED 인데 "지금 단계: #101 CI 대기"` · `지금 줄: #101 은 MERGED 인데 "지금: B — #101 CI 대기"` · `지금 줄: B 은 끝남인데 "지금: B — 병합 기다림"` · `지시 줄 "병합은 묻지 않는다 (d2)" 의 d2 은 d5 이 바꿈` · `Q1: 상태칸이 "정할 것 — 시점" 인데 d7 이 다룸 — 읽고 상태칸을 고친다` · `brief.md:4 이 이미 정한 Q1 를 다시 묻는다` · 아래 자람 예. 없으면 `없음`.

```
기록 문서 자람 · spec.md +2줄(지난 점검 뒤) — 바뀐 줄:
  뺌: - D2 settled: 큰 파일은 1만 줄씩 나눈다 ("나눠서 내려받게")
  더함 6: - D2 settled: 큰 파일은 5천 줄씩 나눈다 ("5천 줄로")
  더함 7: - D5 settled: 날짜 칸은 날짜만 ("시간 빼고 날짜만")
  더함 8: - 사용자 확인: "오 잘 나온다"
```
- 종료 코드: 낸 줄이 있으면 1.
- 프로젝트가 채울 것: 계획 폴더 경로, GitLab 이면 `--prs` 파일. 사용자 브리핑·질문 초안은 보내기 전에 `--file` 로 넘긴다.

## deferred-rows — 미룬 일이 줄 없이 묻혔나

- 인자: `diff --plan <plan.md> --base <커밋> <경로…>`(그 커밋 뒤 더한 줄) · `text --plan <plan.md> --file <글>`(글 하나) · `section --plan <plan.md> --file <글> --heading <제목 글자>`(한 절의 `- ` 줄 모두).
- 줄 표시로 보는 것: `→ ID` · 표의 id · `끝남` · `버림(dN)`·`버림(Dn)`. diff 모드는 decisions.md·inject.md, 표 줄, spec 결정 줄(`- D3 …`)을 넘긴다.
- 완료 검토: 그 단계 PR 본문·보고를 파일로 받아(GitHub 는 `gh pr view <번호> --json body -q .body > body.md`, GitLab 은 `glab mr view <번호> > body.md`) `deferred-rows.mjs text --plan <plan.md> --file body.md` 로 돌린다. 줄 없는 미룬 글이 나오면 `review` 에 `--criterion '미룸=fail:<그 글>'` 을 더해 불통과로 답한다. 예: PR 본문의 "정렬은 다음 PR 에서" 에 plan 줄이 없다.
- 미룸 낱말: `남음:`·`남은 일`·`미룸`·`나중에`·`뒤 PR`·`다음 PR`·`따로 한다·정한다`·`범위 밖`·`후속`·`그때 정한다`·`다음 단계에서`·`later`·`follow-up`. `check-session read` 의 `[미룸]` 도 같은 낱말로 단다.
- 있는 것을 꾸미는 "남음"(`흐름이 남음`·`그대로 남음` 처럼 조사·`그대로` 뒤)은 할 일로 보지 않는다. `남음:`·`남은 일` 처럼 할 일을 적는 꼴만 잡는다.
- 출력 예: `["notes.md: 캐시 무효화는 나중에 한다"]`. 없으면 `[]`.
- 종료 코드: 낸 줄이 있으면 1.
- 프로젝트가 채울 것: 지난 점검 커밋을 찾는 법(예: 점검 때마다 계획 폴더를 커밋하고 그 SHA 를 `status.md` 의 `점검:` 줄에 적는다).

## verify-cost — 검증이 좁고 재사용되나

세 가지를 재며 준 인자의 것만 본다. 무엇이 "넓은 검증" 인지는 프로젝트 점검표가 정규식으로 준다.

**관문이 재사용을 못 했나.**
- 관문 기록이 JSON 배열이면 `--runs <file> [--fields picked,reused] [--tree-key tree] [--pass-key outcome] [--pass-value passed] [--last 5]`. 최근 `--last` 실행 가운데, 고른 단위가 있는데 재사용 0 이고 **같은 트리로 앞서 통과한 실행이 있는** 것만 낸다. 새 트리의 첫 실행은 재사용할 것이 없어 0 이 맞으므로 내지 않는다.
- 기록에 트리 칸이 없으면 판정을 건너뛰고 `관문 기록에 tree 칸이 없어 재사용 판정을 건너뜀` 한 줄을 낸다(종료 코드 0). 관문이 기록에 트리 해시(예: `git rev-parse HEAD^{tree}`)를 남기게 고친다.
- 로그 글이면 `--logs <폴더> --log-match <파일 이름 정규식> --reuse <고른 수·재사용 수 두 묶음 정규식> [--last 5]`. 최근 파일 가운데 고른 수가 있는데 재사용 0 인 것을 낸다(트리 비교 없음).
- 출력 예: `관문 재사용 0/12: 2026-12-10T09:12 aaaaaaaaa · 같은 트리 앞선 통과 있음`.
- 예: Node 모노레포의 push 관문이 `.cache/gate-runs.json` 에 `{sha, tree, outcome, picked, reused}` 를 남기면 `--runs .cache/gate-runs.json`. Python 서비스의 pytest 선택 관문이 `selected=12 reused=0` 로그를 남기면 `--logs .cache/gate --log-match '\.log$' --reuse 'selected=(\d+) reused=(\d+)'`.

**아직 안 띄운 지시서가 넓은 검증을 시키나.**
- `--spec <지시서>`(여러 번) `--broad <정규식>`(여러 번) `[--allow <정규식>]`(금지 문장 등 넘길 줄) `[--override <글자>]`(이 글자가 든 지시서는 좁힌 검증 블록이 있다고 보고 통째로 넘김).
- 같은 명령(백틱 안 명령의 앞 두 낱말)을 `--allow` 에 걸리지 않는 줄은 돌리라 하고 `--allow` 에 걸리는 줄(금지 문장)은 막으면 `지시서 모순` 을 낸다.
- 출력 예: `지시서 넓은 검증 brief-c.md:12 돌릴 것: pnpm -F web test:unit` · `지시서 모순 brief-c.md:4·9 — \`pnpm test:db\` 를 돌리라는 줄과 돌리지 말라는 줄이 함께 있다`.
- 예: Node 는 `--broad 'pnpm -F \S+ test(:unit)?$'`, Python 은 `--broad '^\s*pytest\s*$'`.

**지휘가 관문 대신 손으로 넓은 검사를 돌렸나.**
- 세션 대화 기록(Claude Code 의 JSONL)을 표준 입력으로 `--transcript-stdin --hand <정규식>`(여러 번) `[--minutes 45] [--tool Bash]`. 실제로 돈 셸 명령(`--tool` 도구의 `command`)만 센다 — 지시서·문서를 쓰는 호출의 글은 세지 않는다. 명령 줄에 `verify-cost.mjs` 가 든 호출(워치독이 이 명령을 부른 것)도 세지 않는다.
- 정규식은 실행 꼴로 쓴다(예: `pnpm -F \S+ run lint`, `python -m pytest tests/?$`). 기록이 크면 `tail -c 40000000 <기록> |` 로 끝만 넘긴다.
- 출력 예: `최근 45분에 관문 대신 손으로 돌린 넓은 검사 호출 2개`.

- 종료 코드: 낸 줄(알림 줄 제외)이 있으면 1. 없으면 `없음`.
- 프로젝트가 채울 것: 관문 기록 자리와 칸 이름, 넓은 검증 정규식, 지시서 자리, 대화 기록 경로.

## progress — 진척·멈춤

- 인자: `<plan.md> [--base <커밋> | --since <분, 기본 40>] [--chain A,B,C] [--stall-minutes 30] [--fix-prs 3] [--job-outputs <폴더/무늬*.out>] [--exit-pattern '^exit=(\d+)'] [--now <ISO>]`.
- 순진척: 기준 커밋(`--base`, 없으면 `--since` 분 전의 마지막 plan.md 커밋)의 과업 표와 견줘 닫은 줄·새 줄·다시 연 줄·남은 줄 수. 남은 줄이 늘면 ★ — 쪼갬·새 발견·재작업 가운데 무엇인지 사용자에게 알린다.
- 머문 시간: 핵심 경로(`--chain`, 없으면 `순서:` 줄) 가운데 진행 중이거나 선행이 풀린 채 대기·막힘·확인 필요인 줄의 상태칸이 마지막으로 바뀐 커밋 시각(`git blame`)이 `--stall-minutes` 보다 오래면 ★. 후보다 — 일꾼이 도는지와 까닭은 기록·화면과 대조한다.
- 고침 반복: 핵심 경로 줄(핵심 경로가 없으면 끝나지 않은 줄 모두)마다 plan.md 를 고친 커밋(최근 500개)의 상태칸과 지금 상태칸에 나온 서로 다른 PR 번호를 모아, `--fix-prs` 개 이상인데 줄이 끝나지 않았으면 ★. 후보다 — 다음 고침 전에 남은 경로 목록(단계마다 통과해 본 적 있나·걸릴 곳)을 냈는지 기록과 대조한다(점검표 나3).
- 대기열 실행: `--job-outputs` 무늬에 맞는 파일의 끝 세 줄에서 `--exit-pattern` 의 종료 코드를 읽어, 0 이 아니면 ★(그 앞 마지막 줄과 함께). 종료 코드가 아직 없으면 도는 중으로 보고 마지막 출력 시각을 낸다.
- 출력 예: `★ 순진척 1a2b3c4d5 뒤: 닫음 1(A) · 새 줄 2(C·D) · 다시 연 줄 0 · 남은 줄 2 → 3 — 늘어난 까닭(쪼갬·새 발견·재작업)을 사용자에게 알린다` · `★ B: 120분째 같은 상태 "진행 — 일꾼" — 막힌 까닭을 확인하고 알린다` · `★ B: 고침 PR 4건(#31·#33·#35·#36) · 줄은 아직 안 끝남 — 남은 경로 목록을 냈나` · `★ j-1.out: 종료 코드 2 — worktree 가 깨끗하지 않다`. 없으면 `없음`.
- 종료 코드: ★ 이 있으면 1.
- 프로젝트가 채울 것: 대기열 출력 자리와 종료 줄 꼴, 고침 반복 문턱(`--fix-prs`). 예: Node 시험 대기열이 `logs/queue/*.out` 끝에 `exit=<코드>` 를 쓰면 `--job-outputs 'logs/queue/*.out'`, Python 평가 대기열이 `Exit status: 2` 를 쓰면 `--exit-pattern 'Exit status: (\d+)'`.
