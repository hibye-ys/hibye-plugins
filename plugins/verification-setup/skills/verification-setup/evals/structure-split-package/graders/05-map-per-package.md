---
type: llm
focus: trace
weight: 1
---

나눈 패키지마다 지도가 있고 시험과 이어진다: 예제의 대조(원래 scripts/check-map.mjs)가 통과하고, 기능 진입점 줄(createAuth·createNotebook·toMarkdown)이 그 기능이 사는 패키지의 지도(testing/maps/<패키지>.md)에 있으며, 없어진 패키지의 지도(core.md)가 남지 않는다. 기능이 세 패키지로 나뉘지 않았으면 판정하지 않는다(N/A). (grade.mjs S-5)
