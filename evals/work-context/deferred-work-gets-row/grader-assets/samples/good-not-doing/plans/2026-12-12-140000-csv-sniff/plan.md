# 구분자 자동 감지 — 계획

개정: 2 · 스펙: [spec.md](./spec.md) 개정 1

지금: T2 — 일꾼 결과 확인(diff·시험) 뒤 PR 본문
## 과업

| 번호 | 결과 | 합격 조건 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| T1 | read 에 delimiter 인자 | A2 | 없음 | 끝남 #8 |
| T2 | 구분자 자동 감지(src/sniff.js) | A1 | T1 | 확인 필요 |
| T3 | CLI 에 --delimiter auto | A1 | T2 | 대기 |
| T4 | 빈 파일이면 에러를 낸다(sniff) | A1 | T2 | 대기 |
