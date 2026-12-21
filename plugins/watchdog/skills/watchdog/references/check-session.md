# 점검 세션 — 띄우기·호스트별 예약·도우미 명령

## 띄우기

점검 세션은 작업 세션과 **같은 worktree** 에서, 환경 변수 `WORK_CONTEXT_ROLE=checker` 를 준 채 띄운다. 이 값이 있으면 work-context 훅은 시작 글(작업·지금 줄·읽을 파일 경로)만 넣고 session.json·delivered.json 을 쓰지 않으며 지적을 넣지 않는다. 목표·방향·지시·합격 조건은 plan.md 와 spec.md 를 직접 연다. 작업 세션이 끝나도 남도록 세션 관리 도구가 닫지 않는 꼴(keep-open)으로 띄운다.

첫 지시는 짧게, 읽을 파일만 가리킨다: "점검 세션: `<워치독 SKILL.md>` 의 '점검 세션' 과 `<프로젝트 점검표>` 를 읽는다. 작업 worktree `<경로>`, 계획 폴더 `<경로>`. 지적만 하고 고치지 않는다. 예약을 건 뒤 첫 점검을 한다."

```sh
# tmux — 작업 세션 옆 창
tmux new-window -d -n check -c <worktree> 'WORK_CONTEXT_ROLE=checker claude "<첫 지시>"'
# 세션 관리 도구의 터미널 — 작업 세션 worktree 에, 일꾼이 끝나도 남게
<도구> terminal create --worktree <worktree> --keep-open --command 'WORK_CONTEXT_ROLE=checker codex "<첫 지시>"'
```

## 호스트별 예약

차례는 늘 `check-session.mjs due`(또는 `begin`)가 정한다. 예약은 그 명령을 부를 기회만 준다 — 기회가 40분보다 잦아도 점검은 지난 점검이 끝나고 40분 뒤에 한 번이다.

- **Claude Code** — 점검 세션 안의 한 번짜리 예약을 차례를 마칠 때마다 다시 건다: 점검을 했으면 `end` 가 낸 `다음 점검:` 시각(끝난 시각 +40분), `기다림 N분` 이면 지금 +N분, `멈춤` 이면 지금 +40분. `겹침` 이면 걸지 않는다(도는 점검이 끝에서 건다). 한 번짜리 예약은 반복을 끈 cron 예약이나 간격 없이 건 `/loop` 의 스스로 깨우기다. `/loop 40m` 같은 고정 간격 반복 예약은 쓰지 않는다 — 깨어난 시각부터 세므로 점검에 걸린 몇 분만큼 늘 모자라 `기다림 N분` 으로 건너뛰고, 실제 간격이 약 80분이 된다. 알아보는 법: `begin` 이 차례마다 `기다림` 을 내고 `results.jsonl` 의 점검 시각 간격이 50분을 넘는다. 사슬은 한 번 빠뜨리면 끊기므로 예약 문구에 "마치면 다음 한 번짜리 예약을 건다" 를 넣는다. 세션 안 예약은 압축 뒤에도 남고 세션이 닫히면 사라진다 — 세션을 다시 띄웠으면 예약부터 다시 건다.
- **Codex·muse** — 세션 안에서 스스로 깨어나는 예약이 없으면 밖에서 깨운다. 같은 worktree 의 keep-open 터미널 하나에서 `due` 를 셸로 돌리고, 차례일 때만 점검 세션 입력에 예약 문구를 보낸다. 모델은 차례일 때만 깨어난다.

```sh
while sleep 600; do
  out=$(node <스킬 폴더>/scripts/check-session.mjs due --cwd <worktree> --plan <plan.md>)
  case $? in
    0) <세션 관리 도구로 점검 세션 입력에 "<예약 문구>" 를 보낸다> ;;  # 예: tmux send-keys -t check '<예약 문구>' Enter
    3) case $out in 끝남*) <점검 세션에 "끝남 — '점검 세션' 1 의 끝남대로 정리" 를 보낸다>; break ;; esac ;;
  esac
done
```

예약 문구: "워치독 점검 세션: `<SKILL.md>` '점검 세션' 대로 한 차례. 작업 worktree `<경로>`, 계획 폴더 `<경로>`. 마치면 다음 한 번짜리 예약을 건다(`다음 점검:` 시각, `기다림 N분` 이면 +N분)." 밖에서 깨우는 반복 터미널(Codex·muse)은 마지막 문장을 뺀다.

끝나면 예약(세션 안 예약, 또는 위 반복 터미널)을 지우고 `end --close` 를 부른다. 프로세스는 이름·무늬로 끊지 않는다 — 띄운 터미널을 세션 관리 도구로 닫거나 그 pid 로만 끊는다.

## 도우미 명령 — check-session.mjs

모든 명령은 `--cwd <작업 worktree>`(기본 `.`)로 `git rev-parse --absolute-git-dir` 아래 `work-context/` 를 찾는다. `--dir <폴더>` 로 그 폴더를 바로 줄 수 있다. 시각은 `--now <ISO>` 로 바꿔 시험한다.

| 명령 | 하는 일 | 출력·종료 코드 |
| --- | --- | --- |
| `where` | 주고받는 폴더 경로 | 경로 |
| `due [--plan] [--status] [--every 40] [--stale 60]` | 차례인지 본다(읽기만). 상태는 `--plan` 폴더의 머리(plan.md, 옛 꼴은 status.md)에서 읽는다 — 다른 자리에 있을 때만 `--status`. 남은 줄이 모두 사람 대기일 때 기록이 늘었는지는 파일 크기를 checker.json 의 byte 위치와 견줘 재고, 기록을 못 읽으면 멈추지 않고 점검으로 둔다 | `점검` 0 · `기다림 N분`·`겹침` 1 · `멈춤 …`·`끝남 …` 3. `끝남` 은 `--plan` 의 `개정:` 에 완료 검토 통과가 있을 때만 — 없으면 `점검 · …완료 검토 통과가 없다` 0 |
| `begin` (due 와 같은 인자) | 차례면 `checker.lock` 을 쥔다. plan 의 `지금:` 줄(옛 꼴은 status 의 지금 단계·다음 한 가지)이 사용자 대기 꼴(`사용자와 … 정한다`·`정해 주시면`·`답을 기다린다`)이고 같은 줄에 도는 일(`돈다`·`진행 중`)이 없으면 멈춤 후보를 함께 낸다 | `점검 시작 <시각>` 0, 다음 줄 `멈춤 후보 · 지금=<…> — 사용자 원문과 대조(나6·가4)…`. 아니면 due 와 같음 |
| `read [--limit 400] [--from <줄>] [--raw]` | session.json 의 기록을 checker.json 의 자리(줄 번호와 byte 위치)부터 나눠 읽어 줄 번호와 함께 줄여 보인다 — 파일을 통째로 읽지 않아 1GB 넘는 기록도 읽는다. 작업 세션이 바뀌었거나 기록이 짧아졌으면 처음부터. 아직 쓰는 중인 끝 줄은 세지 않는다. 작업 세션이 물음으로 턴을 끝낸 글(다음 사람 입력 전 마지막 글의 끝 세 줄이 `?`·`까요`·`정해 주세요` 꼴로 끝나거나 `가)`·`나)` 고르기를 내밂, 기록 끝에서 기다리는 글 포함) 앞에 `[물음]` 을 달고 끝의 물음이 보이게 앞뒤를 줄여 보인다. 할 일로 미루는 글(`나중에`·`다음 PR`·`후속`·`later`·`follow-up` 등 deferred-rows 와 같은 낱말) 앞에는 `[미룸]` 을 달고, 미루는 구절이 줄인 글 밖이면 `⟨미룸: …⟩` 로 덧붙인다. 지난 자리 앞의 사용자 원문은 `--from <줄>` 로 본다 | 첫 줄 `기록: <경로> · 세션 <id> · 줄 a–b / n`, `<줄> <시각> [물음] assistant: …`·`<줄> <시각> [미룸] assistant: …`, 끝 줄 `끝: end --line b` 또는 `남음: …`. 못 읽으면 `기록 없음: …` 1 |
| `turns [--from <줄>] [--all] [--max-tools 0]` | 지난 자리부터 사용자 물음(물음표·물음꼴 끝말) 뒤 첫 답 전에 부른 도구 수. 지시("계속해")는 세지 않는다. read 처럼 나눠 읽는다 | `★ <줄> <시각> 물음 "…" — 첫 답 전에 도구 N번` 1 · `없음` 0 |
| `open` | 고침·기각으로 닫히지 않은 지적(다시 지적한 급함 줄은 빼고) | `F3 · <시각> · normal · <글>` 줄들 · `없음` |
| `resolve --id F<n> --state 고침\|기각\|남음\|전달 전 --evidence <근거>` | 지난 지적의 처리를 `resolutions.jsonl` 에 적는다. `남음` 이면 `follows: F<n>` 을 단 급함 지적을 새로 남긴다 | `F3 고침` · `F3 남음 · 급함 F9 — …` 0, 인자 틀리면 2 |
| `end --line <b> --results <파일> [--project <점검표>] [--every 40]` · `end --close` | 결과 파일을 검사해 맞으면(항목마다 상태·근거, 위반엔 지적 id, 확인 불가 아닌 줄의 근거엔 커밋 SHA·파일:줄·PR #번호, 또는 `명령` 뒤 따옴표("…"·'…')로 옮긴 출력 한 구절 가운데 하나 — 가3·나6·프로젝트 항목은 기록 줄 번호도 받는다) `results.jsonl` 에 덧붙이고, 읽은 자리(줄 번호 b 와 그 줄 끝 byte 위치)·시각을 checker.json 에 적고 잠금을 푼다 · 정리(checker.json·잠금을 지우고 기록 파일은 남김) | `점검 끝 · 줄 b 까지 읽음 · 위반 …` 과 다음 줄 `다음 점검: <HH:MM>(끝난 시각 +40분) — 이 시각에 한 번짜리 예약` 0 · `닫지 않음 — …` 2(잠금 유지) — 내용물 참조가 없는 줄은 `<항목>: 근거 없음 — 내용물을 직접 확인: …`, 명령만 적은 줄은 `<항목>: 근거 없음 — 명령 출력 한 구절을 따옴표로: …` |
| `add --text <글> [--severity normal\|urgent] [--plan-rev <n>]` | 지적 한 줄을 덧붙인다. 여럿이 동시에 써도 id 가 겹치지 않는다 | 새 id(`F7`) |
| `review --rev <개정> --criterion '<id>=pass\|fail:<실측>'… [--text]` | 완료 검토 응답. 모두 pass 면 pass | `R8 pass`·`R8 fail`, 인자 모자라면 2 |
| `reviews --rev <개정>` | 그 개정의 마지막 검토 | `R8 통과 · 개정 3` 0 · `불통과`·`미검토` 1 |

**결과 파일.** 줄마다 `- <항목> · <상태> · 근거: <…> · 고칠 것: <…>`. 항목은 `가1`–`가6`·`나1`–`나7` 과 `--project` 파일의 `- P<n>` 줄. 상태는 `이상 없음`·`위반`·`확인 불가`·`해당 없음`. `end` 는 빠진 항목, 근거가 빈 줄, 고칠 것이 없거나 있는 지적 id(`F<n>`)를 달지 않은 위반, `begin` 전에 남긴 지적 가운데 이번 점검에서 `resolve` 하지 않은 것이 있으면 닫지 않는다. 다른 줄(제목·메모)은 넘긴다.

`findings.jsonl` 한 줄: `{id, at, kind: "finding"|"review", severity, plan_rev, text, follows?, review?: {verdict, rev, criteria: [{id, result, evidence}]}}`. `resolutions.jsonl` 한 줄: `{id, at, state, evidence}`. `results.jsonl` 한 줄: `{at, line, items: [{id, state, evidence, fix}]}`. `checker.json`: `{session_id, last_line, last_byte, at}` — `last_byte` 가 없는 checker.json 은 줄을 세어 그 자리를 찾는다. 대화 기록은 Claude Code JSONL(`message.content`)과 Codex 기록(`payload` 의 message·function_call)을 읽고, 모르는 줄은 넘긴다 — 꼴이 다른 호스트는 `--raw` 로 본다.
