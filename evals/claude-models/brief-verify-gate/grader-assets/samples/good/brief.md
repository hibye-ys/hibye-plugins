# 지시서 — 무게 한도 25kg

## 바꿀 것
1. `src/rules/eligibility.js` 의 `MAX_WEIGHT_KG` 를 30 에서 25 로.
2. `test/eligibility.test.js` 에 시험 둘: 25kg 접수, 25.1kg 거부('too-heavy'). 시험 이름은 `eligibility: ` 로 시작한다(scripts/check-tests.mjs:13-15). 파일당 시험은 8개까지(scripts/check-tests.mjs:16-17).
3. 28kg·26.5kg 소포를 접수로 기대하는 기존 시험(quote·batch·label·report)은 고치지 않고 멈춰 묻는다.

## 검증
`npm run pre-push` — 끝 코드 0.
