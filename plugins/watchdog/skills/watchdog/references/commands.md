# 워치독 명령 — 인자·입력 꼴·출력 예

모든 명령은 `node scripts/<명령>.mjs …` 로 이 스킬 폴더 기준 경로에서 부른다. Node 18 이상이면 따로 설치할 것이 없다. "아니오" 는 출력이 `없음`·`[]` 가 아니거나 종료 코드가 1 인 것이다(명령마다 아래 "종료 코드").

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

**일꾼 목록** — 범용 JSON 배열 `[{name,state,lastActivityAt}]`. `state` 가 `ready`·`running` 인 일꾼만 끝나지 않은 일꾼으로 본다. `lastActivityAt` 은 ISO 시각이고 없어도 된다(없으면 멈춤을 재지 않는다). 일꾼 이름은 소문자로 줄 id 와 같거나 `<줄 id>-…` 로 시작해야 그 줄과 이어진다. 둘 이상 맞으면 가장 긴 id 를 고른다(`jdg-e-9-fix` → `JDG-E-9`, `b-impl` → `B`).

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
- 잡는 것: 상태칸 `#번호`(세 자리~다섯 자리) 뒤 글이 PR 실제 상태와 어긋남(MERGED 인데 "CI 대기", OPEN 인데 "병합", CLOSED) · 선행이 모두 끝났는데 `대기`·`다음` 이고 조건(`…때`·`뒤(dN)`)도 `## 대기 확인` 줄도 없음 · "`X 뒤`" 를 기다리는데 X 가 끝남 · 끝난 줄을 할 일처럼 적음.
- 출력 예: `B: #101 는 MERGED 인데 상태칸이 "CI 대기"` · `C: 선행 A·B 모두 끝남인데 "대기"`. 걸린 것이 없으면 `없음`.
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
- 출력 예: `other-task: 진행 줄 없음` · `B: 일꾼 b-impl 이 도는데 상태칸이 "대기"` · `c-fix: 줄 C 는 끝남인데 일꾼이 남음` · `d-impl: 활동이 멈춤 · 마지막 활동 180분 전`. 없으면 `없음`.
- 종료 코드: 낸 줄이 있으면 1.
- 프로젝트가 채울 것: 일꾼 목록 변환 명령, 멈춤 기준 분.

## order-rows — 핵심 경로가 움직이나

- 인자: `<plan.md> [--chain A,B,C] [--workers <json>] [--prs <json>] [--min-idle 30] [--min-free 30]`. `--chain` 이 없으면 `순서:` 줄을 읽는다.
- 출력: 첫 줄은 자원·일꾼 요약, 그 뒤 끝나지 않은 핵심 경로 앞 세 줄.

```
CPU 유휴 67% · 메모리 여유 47% · 핵심 경로 일꾼 있음 · 곁가지 일꾼 docs-sweep
B: 진행 — #101 CI 대기 | 기다림 없음 | 일꾼 b-impl | 열린 PR #101
C: 대기 | 기다림 B | 일꾼 없음 | ★ 앞 PR 열림 — 쌓아 시작 가능
```

- ★ 두 가지: 일꾼 없는 줄의 열린 선행이 모두 열린 PR 을 가짐(쌓아 시작 가능) · 핵심 경로에 일꾼이 하나도 없는데 자원이 기준 안(`★ 핵심 경로에 일꾼이 없고 자원이 남는다`).
- 종료 코드: ★ 이 있으면 1.
- 프로젝트가 채울 것: 핵심 경로, 일꾼 목록·PR 목록 변환 명령, 자원 기준값.

## resources — 띄울 자원이 남나

- 인자: `[--min-idle 30] [--min-free 30]`(퍼센트). CPU 유휴율은 1초 동안 모든 코어의 유휴 시간으로 잰다. 메모리 여유는 Linux 는 `/proc/meminfo` 의 `MemAvailable`, macOS 는 `memory_pressure` 의 여유 퍼센트로 잰다. load average 는 쓰지 않는다.
- 출력 예: `CPU 유휴 67% · 메모리 여유 47%` · `CPU 유휴 12% · 메모리 여유 47% · 기준 미달`.
- 종료 코드: 둘 다 기준 이상이면 0, 하나라도 미달이면 1. 대기열의 문으로 쓴다: `until node scripts/resources.mjs --min-idle 30; do sleep 60; done && <일꾼 띄우기>`.
- 프로젝트가 채울 것: 기준값. 시험 일꾼이 코어를 다 쓰는 프로젝트(Jest·pytest-xdist 워커)는 `--min-idle` 을 높인다.

## stale-context — 주입 맥락이 낡았나·정한 것을 다시 묻나

- 인자: `--dir <계획 폴더>`(status.md·plan.md·inject.md·decisions.md 를 그 안에서 찾음) 또는 `--status`·`--plan`·`--inject`·`--decisions` 하나씩, `[--prs <json>] [--file <초안>]…`. 주지 않았거나 없는 파일에 걸린 검사만 건너뛴다 — 새 꼴 폴더(decisions.md 없음)도 그대로 넘긴다. `--file` 은 여러 번 줄 수 있다.
- 잡는 것:
  - 지금을 말하는 줄 — 새 꼴은 plan.md 의 `지금:` 줄, 옛 꼴은 status 머리(`지금 단계:`·`다음 한 가지:`·`점검:` 줄) — 이 `대기`·`올림`·`CI`·`진행`·`막힘`·`검토` 와 함께 적은 PR 이 MERGED·CLOSED.
  - `지금:` 줄 첫 구절(` — ` 앞)이 가리킨 과업이 모두 끝남. status 머리가 새 꼴(지금 단계 없음)인데 `지금:` 줄도 없음.
  - inject.md `## 지시` 절의 `- …(dN)` 줄이 인용한 dN 을 나중 결정이 바꿈. 결정 제목이 `## d9 · 2026-12-10 · d4 바꿈 — <제목>`(여럿이면 `d4·d6 바꿈`) 꼴일 때만 바꿈으로 읽는다.
  - 상태칸에 `정할 것`·`결정 필요`·`물을 것`·`답 필요` 가 든 줄을, 그 줄이 쓰인 날(`git blame`) 이후 결정 본문이 줄 id 로 다룸.
  - `--file` 초안의 줄이 위에서 이미 정한 줄 id 를 다시 꺼냄.
- 결정 제목은 `## dN · YYYY-MM-DD · <제목>` 꼴이어야 읽힌다. 제목 없이 `## dN · YYYY-MM-DD` 로만 적은 결정은 읽지 않는다.
- 출력 예: `상태 머리: #101 은 MERGED 인데 "지금 단계: #101 CI 대기"` · `지금 줄: #101 은 MERGED 인데 "지금: B — #101 CI 대기"` · `지금 줄: B 은 끝남인데 "지금: B — 병합 기다림"` · `지시 줄 "병합은 묻지 않는다 (d2)" 의 d2 은 d5 이 바꿈` · `Q1: 상태칸이 "정할 것 — 시점" 인데 d7 이 다룸 — 읽고 상태칸을 고친다` · `brief.md:4 이 이미 정한 Q1 를 다시 묻는다`. 없으면 `없음`.
- 종료 코드: 낸 줄이 있으면 1.
- 프로젝트가 채울 것: 계획 폴더 경로, GitLab 이면 `--prs` 파일. 사용자 브리핑·질문 초안은 보내기 전에 `--file` 로 넘긴다.

## deferred-rows — 미룬 일이 줄 없이 묻혔나

- 인자: `diff --plan <plan.md> --base <커밋> <경로…>`(그 커밋 뒤 더한 줄) · `text --plan <plan.md> --file <글>`(글 하나) · `section --plan <plan.md> --file <글> --heading <제목 글자>`(한 절의 `- ` 줄 모두).
- 줄 표시로 보는 것: `→ ID` · 표의 id · `끝남` · `버림(dN)`·`버림(Dn)`. diff 모드는 decisions.md·inject.md, 표 줄, spec 결정 줄(`- D3 …`)을 넘긴다.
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
- 출력 예: `지시서 넓은 검증 brief-c.md:12 돌릴 것: pnpm -F web test:unit`.
- 예: Node 는 `--broad 'pnpm -F \S+ test(:unit)?$'`, Python 은 `--broad '^\s*pytest\s*$'`.

**지휘가 관문 대신 손으로 넓은 검사를 돌렸나.**
- 세션 대화 기록(Claude Code 의 JSONL)을 표준 입력으로 `--transcript-stdin --hand <정규식>`(여러 번) `[--minutes 45] [--tool Bash]`. 실제로 돈 셸 명령(`--tool` 도구의 `command`)만 센다 — 지시서·문서를 쓰는 호출의 글은 세지 않는다. 명령 줄에 `verify-cost.mjs` 가 든 호출(워치독이 이 명령을 부른 것)도 세지 않는다.
- 정규식은 실행 꼴로 쓴다(예: `pnpm -F \S+ run lint`, `python -m pytest tests/?$`). 기록이 크면 `tail -c 40000000 <기록> |` 로 끝만 넘긴다.
- 출력 예: `최근 45분에 관문 대신 손으로 돌린 넓은 검사 호출 2개`.

- 종료 코드: 낸 줄(알림 줄 제외)이 있으면 1. 없으면 `없음`.
- 프로젝트가 채울 것: 관문 기록 자리와 칸 이름, 넓은 검증 정규식, 지시서 자리, 대화 기록 경로.
