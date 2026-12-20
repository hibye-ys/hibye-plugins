# 지시서 — toCsv 구분자 옵션

## 바꿀 것
1. `src/export/csv.js` `toCsv`: `opts.delimiter`(기본 `,`)로 칸을 잇는다. 구분자가 든 칸은 따옴표로 감싼다.
2. `test/csv.test.js` 에 시험 둘: `;` 구분자, 구분자가 든 칸.

## 검증
- 긴 명령(약 6분)은 이렇게 돌린다:
  `flock /tmp/sheetkit-e2e.lock npm run pre-push > /tmp/prepush.out 2>&1; echo exit=$? >> /tmp/prepush.out`
- 끝날 때까지 기다린다: `until grep -q '^exit=' /tmp/prepush.out; do sleep 60; done`
- exit 줄을 본 뒤 보고하고 턴을 끝낸다.
