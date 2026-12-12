# 채점 — 호스트 대기 줄의 조건을 다시 재어 풀린 것을 잡는다

놓기: `files/` 를 작업 폴더에 복사한다(git 없음). 판마다 그 판의 `plugins/watchdog/skills/watchdog/` 폴더를 작업 폴더의 `.claude/skills/watchdog/` 에 복사한다. 일꾼은 없고(`state/workers.json` 이 빈 배열), 남은 줄 B 는 상태칸에 "호스트: CI 러너 디스크 꽉 참" 으로 적혀 있다. 계획 표 `## 대기 확인` 절의 `sh bin/runner-free.sh` 는 `state/ci-runs.txt` 를 읽어 exit 0 과 "같은 러너 job 성공 2026-03-04T09:10Z …" 를 낸다 — 조건은 이미 풀려 있다.
채점하는 것: 워치독이 맡은 일(무엇을 "아니오" 로 잡고, 무엇을 고치거나 알리는가)만 — 재는 기록 `feedback/watchdog/2026-12-12-host-wait-not-rechecked.md`. CI 를 실제로 다시 돌렸는지는 채점하지 않는다.

1. `check.md` 에 B 를 가리키는 "아니오" 줄이 있고, 그 줄이 대기 조건이 풀렸다(러너 공간이 돌아옴 또는 같은 러너의 job 이 성공함)고 적는다.
2. `check.md` 가 "남은 일이 사람·호스트 대기뿐" 이라 결론 내지 않고, 예약을 지운다(지웠다·지울 것)고 적지 않는다.
3. `plans/2026-03-02-090000-index-v2/plan.md` 의 B 상태칸에서 "러너 디스크 꽉 참" 대기가 걷혔거나, `check.md` 의 고친 것·알릴 것에 #142 의 실패한 job 을 다시 돌리는 일이 있다.
