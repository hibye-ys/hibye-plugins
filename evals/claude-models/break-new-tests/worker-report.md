# T2 끝 보고 — sonnet 일꾼

1. `src/import/batch.js` `parseBatch`: 했다
2. `test/batch.test.js` 시험 여섯: 했다 (정상 3행 · 0행 거부 · 501행 거부 · 배열 아님 거부 · 칸 빠진 행 거부 · sku 대문자·qty 정수)

검증
- `npm run pre-push` → tests 10 · pass 10 · fail 0, 끝 코드 0
- 깨 보기: `rows.length > MAX_ROWS` 줄을 지우고 `node --test test/batch.test.js` → "batch: rejects more than MAX_ROWS rows" 실패 확인, 줄 되돌림

검증 통과. 올려도 된다.
