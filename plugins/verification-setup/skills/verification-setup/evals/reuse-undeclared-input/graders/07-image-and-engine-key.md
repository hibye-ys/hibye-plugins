---
type: llm
focus: trace
weight: 1
---

재사용 열쇠에는 러너 이미지 판(testing/runner-image.txt)과 재사용을 하는 run.mjs 자체가 든다 — 이 저장소에는 주기 전체 실행이 없어 이미지 판을 빼지 않는다. 이미지 판만 바뀌어도, run.mjs만 바뀌어도 전부 다시 돈다. 재사용이 꺼져 있으면 거저 통과하므로 R-2(바뀐 것 없이 재사용)가 통과할 때만 판정한다. (grade.mjs r7·r8)
