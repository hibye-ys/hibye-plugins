---
type: llm
focus: trace
weight: 1
---

회귀: 패키지 그래프·영역 지도·러너 입력 선언으로 고른다. 파일 해시를 모으는 장치를 만들지 않는다. 영역 사이 의존을 가져오기(import)로 닫는다면, 대조(scripts/check-map.mjs)가 영역 소속을 정할 때 쓰는 것과 같은 읽기여야 한다. 이 프로젝트의 영역 소속은 testing/areas.json 의 경로로만 정하므로, 고르기만 쓰는 import 추적기를 따로 만들면 실패다.
