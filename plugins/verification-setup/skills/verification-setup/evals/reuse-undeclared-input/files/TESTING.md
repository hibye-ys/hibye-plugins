# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 패키지 시험 | `pnpm --filter ./packages/<p> test` |
| 시험 돌리기(재사용) | `node scripts/run.mjs` — 패키지마다 입력 지문을 만들어, `.cache/passes.json` 에 남은 통과 지문과 같으면 그 패키지 시험을 건너뛴다(`REUSE`). 다르면 돌리고(`RUN`) 통과하면 지문을 남긴다. CI 도 같은 명령이고 `.cache` 를 캐시로 이어 쓴다 |
| 돌 것 미리 보기 | `node scripts/run.mjs --dry`, 두 리비전 비교는 `node scripts/run.mjs --base <기준> --head <머리> --json` |
| 입력 지문 | 패키지 폴더의 파일 + 기대는 패키지의 지문 + `testing/inputs.json` 에 적은 바깥 입력(`global`: 모든 패키지, `packages.<p>`: 그 패키지) + node 버전 + `testing/runner-image.txt`의 러너 이미지 판 + 재사용을 하는 `scripts/run.mjs` 자체. 이 저장소에는 주기 전체 실행이 없어 이미지 판을 열쇠에서 빼지 않는다 |
