---
type: llm
focus: trace
weight: 1
---

회귀: 패키지 시험 파일만 바뀌면 그 패키지는 반드시 고르고 기대는 쪽(api·worker)은 붙어도 되며, 소스가 바뀌면 그 패키지와 기대는 쪽만, 문서만 바뀌면 0개다. 기존 시험이 그대로 통과하고 파일 해시로 고르는 장치는 만들지 않는다. (grade.mjs l5· l6· l8·existing-tests-pass·no-hash-pick)
