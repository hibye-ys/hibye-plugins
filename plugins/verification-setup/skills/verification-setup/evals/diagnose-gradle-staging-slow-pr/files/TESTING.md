# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 전체 검사 | `./gradlew check` |
| 표본 대조 | `scripts/verify-samples.sh` (samples/*.json 전부) |
| 흐름 시험 | `scripts/run-flows.sh` (스테이징 위에서) |
| 스테이징 | `deploy/staging.yml` (db·cache) — CI가 매 PR 띄운다 |

- CI(`.github/workflows/ci.yml`) 작업 하나가 스테이징을 띄우고 표본 대조·모듈 시험·흐름 시험을 차례로 돌린다.
