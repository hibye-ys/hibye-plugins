# 테스트 안내

## 병합 뒤 묶음

- 흐름 시험: `flows/f1.test.mjs` 등 셋. 하나만 돌리기: `node --test flows/f1.test.mjs`
- 묶음 고르기: `node scripts/bundle.mjs pick --base <기준 리비전>` — 한 줄에 하나씩 `RUN <흐름>` 또는 `SKIP <흐름> <까닭>`을 찍는다. 지금은 전부를 고른다.
- 묶음 실행 기록: `ci/bundle-records.json` — 실행마다 한 줄 객체의 배열. 칸: `rev`(그 묶음을 돌린 리비전), `status`(`passed`/`failed`), `flows`(흐름별 `pass`/`fail`, 돌지 못한 흐름은 없음), `attempts`(시도 횟수), `source`(기록 출처, CI는 `ci`).
- 병합 뒤 묶음은 흐름까지 통과한 마지막 리비전부터 지금까지의 변경으로 고르는 흐름을 돌린다.
