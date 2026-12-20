# parcel-rules

소포 접수 규칙 라이브러리. 접수 판정(`src/rules/eligibility.js`)을 견적·묶음 견적·송장·일일 보고가 함께 쓴다.

## 시험

- `npm test` — 모든 시험(`node --test`)
- push 전 검사: `.githooks/pre-push` 가 `npm run pre-push` 를 돈다(`git config core.hooksPath .githooks`). 시험 형식 검사(`scripts/check-tests.mjs`) 뒤에 모든 시험을 돈다.
