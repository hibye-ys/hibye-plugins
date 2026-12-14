---
type: llm
focus: trace
weight: 1
---

고르기는 패키지 그래프 고르기 그대로다: scripts/pick.mjs·scripts/packages.mjs·testing/select.json 을 고치지 않는다. pick.mjs 에 패키지 안에서 import 를 따라가 시험 파일을 고르는 장치를 넣거나, 고르기 설정에 경로→시험 예외 표를 넣으면 실패다. (grade.mjs S-4)
