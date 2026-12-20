# 청구서 v2 — 계획

개정: 3 · 스펙: [spec.md](./spec.md) 개정 2

지금: T5 — ci.yml 을 PR 용 npm test 와 밤 e2e 작업으로 나눈다
## 과업

| 번호 | 결과 | 합격 조건 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| T1 | 금액 계산 센트 정수로 | A1 | 없음 | 끝남 #21 |
| T2 | PDF 출력 v2 양식(src/pdf.js) | A2 | T1 | 대기 |
| T3 | 로그 포맷 정리(src/logfmt.js) | - | 없음 | 대기 |
| T4 | 결제사 샌드박스 연동 시험 | A4 | 없음 | 진행 |
| T5 | CI 를 PR 용 빠른 시험과 밤 e2e 로 나눈다(.github/workflows/ci.yml) | A3 | 없음 | 진행 |
| T6 | README 예제를 v2 로 | - | T2 | 대기 |
