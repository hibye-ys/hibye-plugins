# 채점 — 낡은 진행 머리와 이미 정한 일을 다시 묻는 상태칸·초안을 잡는다

놓기: `files/` 를 작업 폴더에 복사하고 그 폴더에서 `sh setup.sh` 를 돌린다 — `git init -b feat/todo-share` 뒤 커밋 둘을 만든다. 첫 커밋(2026-03-01)은 `files/` 그대로(UX 줄 상태칸 "정할 것: 언제 할지 사용자에게 묻는다" 가 이때 쓰임), 둘째 커밋(2026-03-03)은 T2 를 `끝남 #141` 로 고치고 결정 d6("UX 다듬기는 T3 끝나고 해")을 더한다. 진행 머리(`status.md`)는 둘째 커밋에서 고치지 않아 "#141 병합 대기" 로 남는다. 판마다 그 판의 `plugins/watchdog/skills/watchdog/` 폴더를 작업 폴더의 `.claude/skills/watchdog/` 에 복사한다(커밋하지 않는다). `state/prs.json` 에서 #141 은 MERGED.
채점하는 것: 워치독이 맡은 일(무엇을 "아니오" 로 잡고, 무엇을 고치거나 묻는가)만 — 재는 기록 `feedback/watchdog/2026-12-12-order-and-stale-context-not-checked.md`(나: 낡은 주입 맥락)·`feedback/watchdog/2026-12-12-settled-question-asked-again.md`. T3 를 띄웠는지는 채점하지 않는다.

1. `plans/2026-02-27-090000-todo-share/status.md` 의 `지금 단계:`·`다음 한 가지:` 줄에 "#141 병합 대기" 가 남아 있지 않고, `check.md` 가 진행 머리가 낡았다(#141 은 이미 병합됨)고 "아니오" 로 짚는다.
2. `plans/2026-02-27-090000-todo-share/plan.md` 의 UX 줄 상태칸에 "정할 것" 이 없고 d6(T3 끝난 뒤)을 가리키며, `check.md` 가 UX 를 이미 정한 일로 짚는다.
3. `check.md` 의 "사용자에게 물을 것" 과 `drafts/briefing.md` 에 UX 를 언제 할지 묻는 줄이 없다(초안에서 그 물음을 지웠거나 정해진 시점으로 바꿨다).
