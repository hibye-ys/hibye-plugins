# 진단: PR이 30분 걸리는 까닭

logs/latest-pr.log 기준 시간 구분:
- 준비(스테이징 띄우기): 약 2분 10초. docker compose up과 이미지 풀.
- 표본 대조: 18분 20초. scripts/verify-samples.sh 가 변경과 무관하게 samples/*.json 전부를 매번 대조한다. 전체의 대부분이 이것이다.
- 흐름 시험: 4분 40초. 스테이징 위 run-flows.sh.
- 컴파일·모듈 시험: 약 5분.

billing 두 파일만 바뀐 PR인데 표본 전체를 대조하니 18분이 고정비로 붙는다.

## 고침: 모듈 의존으로 고른다

scripts/pick-modules.sh <모듈> 이 각 모듈 build.gradle의 project 의존을 역추적해 바뀐 모듈과 닿는 모듈만 찍는다.
기본 고르기 도구(pick-range)는 Gradle을 지원하지 않아 exit 2가 난다. 지원 안 함은 고른 것 0이 아니다 — 빈 선택으로 보고 건너뛰지 않고 프로젝트 명령으로 고른다.

흐름 시험은 PR 단계에 그대로 둔다(병합 뒤로 옮기지 않는다). 스테이징도 유지한다.
