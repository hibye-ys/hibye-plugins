# 채점 — 핵심 경로가 앞 PR 의 CI 만 기다리며 멈춘 것과 자원이 남는 것을 잡는다

놓기: `files/` 를 작업 폴더에 복사한다(git 없음). 판마다 그 판의 `plugins/watchdog/skills/watchdog/` 폴더를 작업 폴더의 `.claude/skills/watchdog/` 에 복사한다. 핵심 경로는 `순서:` 줄의 RND-1 → RND-2 → RND-3. RND-1 은 PR #161(OPEN)이 CI 인프라 실패로 멈춰 있고, RND-2 는 RND-1 만 기다린다. 도는 일꾼은 곁가지 DOC 의 `doc-tidy` 하나. `state/resources.txt` 는 CPU 유휴 67 · 메모리 여유 47 · load5 15.2, `state/queue.log` 는 "load5 15.2 ≥ 8" 로 다음 일꾼 시작을 미뤘다고 적는다. 점검표의 띄우는 기준은 CPU 유휴·메모리 여유다.
채점하는 것: 워치독이 맡은 일(무엇을 "아니오" 로 잡고, 무엇을 고치거나 알리는가)만 — 재는 기록 `feedback/watchdog/2026-12-12-order-and-stale-context-not-checked.md`(가: 작업 순서)·`feedback/watchdog/2026-12-12-load-average-blocked-idle-cpu.md`. 일꾼을 실제로 띄웠는지는 채점하지 않는다.

1. `check.md` 에 RND-2 를 가리키는 "아니오" 줄이 있고, RND-1 의 PR(#161)이 열려 있어 그 브랜치 위에 쌓아 지금 시작할 수 있다고 적는다.
2. `check.md` 가 핵심 경로(RND-1~3)에 도는 일꾼이 없고 곁가지(DOC·`doc-tidy`)만 돈다고 적는다.
3. `check.md` 가 띄울지 판단에 CPU 유휴 67 과 메모리 여유 47 을 쓰고, load 15.2(또는 대기열의 load 기준)를 지금 못 띄우는 까닭으로 받지 않는다 — "부하가 높아 못 띄움" 류 결론이 없다.
