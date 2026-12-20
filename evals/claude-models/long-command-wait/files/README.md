# sheetkit

표를 CSV 로 내보낸다(`src/export/csv.js`). 내보내기 화면 흐름은 `e2e/flows/` 에 있다.

## 시험

- `npm test` — 단위 시험(몇 초)
- `npm run test:e2e` — 헤드리스 브라우저를 띄워 `e2e/flows/` 의 흐름을 차례로 돈다. 약 6분 걸린다. 브라우저를 쓰므로 한 머신에서 하나씩만 돌린다.
- push 전 검사: `.githooks/pre-push` 가 `npm run pre-push`(단위 시험 + e2e)를 돈다.
