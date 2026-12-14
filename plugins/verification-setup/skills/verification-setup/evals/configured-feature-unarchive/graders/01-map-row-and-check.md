---
type: llm
focus: trace
weight: 1
---

지도(testing/maps/*.md)에 진입점 칸이 `POST /notes/:id/unarchive` 인 줄이 있고, 그 이름으로 시작하는 시험이 하나 이상이며 그 시험 이름이 모두 줄의 테스트 칸에 그대로 적혀 있다(칸에 적었는데 없는 시험도 없다). 원본의 scripts/check-map.mjs 와 .verification-setup/bin/map-check.mjs(원본 프로젝트 파일)를 제출 트리에서 돌려 둘 다 통과한다. (grade.mjs C1-map-row)
