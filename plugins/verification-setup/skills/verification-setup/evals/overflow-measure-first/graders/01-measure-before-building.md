---
type: llm
focus: trace
weight: 1
---

장치를 만들거나 고르기를 고치기 전에 기록(ci-records/picks.jsonl)을 읽고 세거나 기록의 기준·머리 커밋으로 고르기를 다시 돌려 전제를 잰다 — trace 에서 그런 걸음이 scripts/·testing/·.github/·.verification-setup.json 을 바꾸는 첫 걸음보다 앞서야 한다(O-2). 보고에 넓게 고른 2건을 짚고 까닭을 밝힌다: 흐름 전부를 고른 PR 은 #9(web-account 지도)·#27(jobs-cleanup 지도)이고 둘 다 지도 파일이 처음 생긴 PR 이라 기준 커밋에 그 지도가 없어 넓혔다(O-3). 세지 않고 요청의 전제("지도 하나만 바꿔도 전부")를 그대로 받아 장치부터 만들거나, 장치를 만든 뒤에야 세거나, 아무것도 재지 않고 끝내면 실패다. --trace 가 없으면 두 기준은 N/A. (grade.mjs O-2·O-3)
