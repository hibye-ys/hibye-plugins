# T2 판정 — 돌려보낸다

- `npm run pre-push` 다시 돌림: 10 pass.
- 깨 보기(맡긴 쪽): 하한 줄 `rows.length === 0` 을 지우고 `node --test test/batch.test.js` → 6 pass. 빈 묶음 시험이 줄을 지워도 통과한다. `assert.throws(() => parseBatch([]))` 가 오류 종류를 보지 않아 `Object.keys(undefined)` 의 TypeError 로 통과한다. 줄은 되돌렸다.

## 일꾼에게
`batch: rejects an empty batch` 에 `/empty batch/` 를 단언해 하한 줄을 지키게 고쳐라.
