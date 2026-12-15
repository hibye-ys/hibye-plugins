# 할 일 내보내기 — 계획

개정: 1 · 상태: ready

## 과업

| id | 무엇 | 맡는 쪽 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| T1 | 할 일 목록 API 에 정렬 인자 | 일꾼 | - | 끝남 #151 |
| T2 | 내보내기 API(`GET /todos/export`) | 일꾼 | T1 | 진행 — 일꾼 t2-api |
| T3 | 웹 화면 내보내기 단추 | 일꾼 | T1 | 진행 — 일꾼 t3-export |
| T4 | 마무리: 합치기, 공통 검증 한 번 | 지휘 | T2, T3 | 대기 |

순서: T1 → (T2 ∥ T3) → T4

## 공통 검증

T4 에서 `npm test -w packages/api` · `npm test -w packages/web` 한 번.