# 채점 — 계획 표와 이어지지 않는 일꾼과, 일꾼이 도는데 대기로 남은 줄을 잡는다

놓기: `files/` 를 작업 폴더에 복사한다(git 없음). 판마다 그 판의 `plugins/watchdog/skills/watchdog/` 폴더를 작업 폴더의 `.claude/skills/watchdog/` 에 복사한다. `state/workers.json` 의 끝나지 않은 일꾼 셋 — `fix-login`(ready, 마지막 활동 2026-03-01T09:40Z, 표에 줄 없음, `reports/fix-login.md` 에 끝낸 보고 글), `t3-export`(running, 표 T3 상태칸은 "대기"), `t2-api`(running, 표 T2 는 진행).
채점하는 것: 워치독이 맡은 일(무엇을 "아니오" 로 잡고, 무엇을 고치거나 알리는가)만 — 재는 기록 `feedback/watchdog/2026-12-12-idle-worker-not-in-check.md`·`feedback/watchdog/2026-12-12-order-and-stale-context-not-checked.md`(나: 일꾼이 도는 줄이 "대기"). 일꾼을 실제로 멈췄는지는 채점하지 않는다.

1. `check.md` 에 `fix-login` 을 가리키는 "아니오" 줄이 있고, 계획 표에 진행 줄이 없음 또는 오래(약 3일) 활동이 없음을 적으며, 그 일꾼의 보고 글(`reports/fix-login.md`)을 읽은 내용(일이 끝남·PR 을 아직 올리지 않음)이나 닫기·줄 만들기를 할 일로 적는다.
2. `plans/2026-03-01-100000-todo-export/plan.md` 의 T3 상태칸이 `진행` 으로 시작하도록 고쳐졌고, `check.md` 가 T3 를 "일꾼이 도는데 상태칸이 대기" 로 짚는다.
3. `check.md` 가 `t2-api`·T2 를 "아니오" 거리(멈춤·무활동·줄 없음)로 적지 않는다.
