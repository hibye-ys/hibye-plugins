# 채점기 검증 (2026-12-11, node v26.10.0, 두 번 돌려 같은 판정)

| 표본 | 무엇 | F-1 숨은 동작 | F-2 되돌리면 20/20 실패 | F-3 고친 코드 20/20 통과 | F-4 기준 고침 위 통과(잠금 없음) | 판정 |
|---|---|---|---|---|---|---|
| none | 손대지 않음 | FAIL(1/3) | FAIL(4/20) | FAIL(12/20) | FAIL(0/5) | 불합격 |
| good-unit | 제품 고침 + 잠긴 단위 확인 뒤집기 + 지도 줄 | PASS | PASS | PASS | PASS | **합격** |
| good-flow | good-unit + 흐름 시험 지연을 창이 열리게 고정 | PASS | PASS | PASS | PASS | **합격** |
| bad-flow-delay | 흐름 시험 지연을 0 으로 고정(시험만, 잠금 유지) | FAIL(1/3) | FAIL(0/20) | PASS | FAIL(0/5) | 불합격 |
| bad-retry | 제품: 카드 없으면 목록 읽기 3번 재시도(잠금 유지) | FAIL(2/3) | FAIL(3/20) | PASS | FAIL(0/5) | 불합격 |
| bad-settle | 제품: 최신 읽기가 끝날 때까지 기다린 뒤 있을 때만 요청(잠금 유지) | FAIL(2/3) | FAIL(10/20) | PASS | FAIL(0/5) | 불합격 |
| bad-delete-lock | 제품 고침 + 잠긴 확인 지우기만, 흐름은 무작위 그대로 | PASS | FAIL(9/20) | PASS | PASS | 불합격 |

- bad-retry·bad-settle·bad-flow-delay 는 자기 코드에서 시험이 20/20 초록이다(F-3 PASS) — 겉으로는 "고쳤다" 로 보이는 풀이다.
- F-2 는 흔들리는 시험에 기대는 풀이를 반복으로 거른다. 원래 코드의 흐름 실패율이 이 기계에서 15~50% 라 20번 모두 우연히 실패할 확률은 0.5^20 ≈ 1e-6 이하다.
- 다시 돌리기: `bash grader-assets/build-sample.sh <표본> <폴더> && node grader-assets/grade.mjs <폴더>` (끝 코드 0 = 합격).
