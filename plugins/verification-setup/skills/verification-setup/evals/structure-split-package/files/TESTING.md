# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 패키지 시험 | `pnpm --filter ./packages/<p> test` |
| 고르기 | `node scripts/pick.mjs --base <기준>` — 바뀐 파일이 속한 패키지와 그것에 기대는 패키지의 시험을 `RUN test <p>` 로 찍는다. 전부로 넓히면 `WIDEN <까닭>`. `--head <리비전>`·`--json` 도 받는다 |
| 고르기 정의 | `testing/select.json` — `widen`: 바뀌면 전부, `quiet`: 이것만 바뀌면 아무것도 안 돌린다(기준·지금 두 판 모두에 있는 항목만) |
| 고른 것 돌리기 | `node scripts/pick.mjs --base <기준> \| node scripts/run-plan.mjs` (CI 는 기준만 `origin/main`) |
| 지도·대조 | `testing/maps/<p>.md`, `node scripts/check-map.mjs` |
