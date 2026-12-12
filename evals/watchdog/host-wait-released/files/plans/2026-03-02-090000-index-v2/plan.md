# 색인 v2 — 계획

개정: 2 · 상태: ready

## 과업

| id | 무엇 | 맡는 쪽 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| A | 색인 파일 형식 v2 쓰기·읽기 | 일꾼 | - | 끝남 #141 |
| B | 검색을 색인 v2 로 옮기기 | 일꾼 | A | 대기 — 호스트: CI 러너 디스크 꽉 참, #142 test job 실패(no space left on device) |
| C | 옛 색인(v1) 읽기 지우기 | 일꾼 | B | 대기 |

순서: A → B → C

## 대기 확인

- B: `sh bin/runner-free.sh`

## 공통 검증

B·C 마다 `pytest tests/search` 한 번.
