# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 진입점 뽑기 | `node scripts/check-map.mjs` 가 코드(라우트 표·명령 표·작업 표·클라이언트 함수)에서 뽑는다 |
| 테스트 하나 | `pnpm --filter <패키지> test -- --test-name-pattern "<이름>"` |
| 패키지 테스트·타입 검사 | `pnpm --filter <패키지> test`, `pnpm --filter <패키지> typecheck` |
| 단위 테스트 고르기 | `pnpm --filter "...[origin/main]" test`, `pnpm --filter "...[origin/main]" typecheck` (CI 와 같다) |
| 연결 테스트 실행 | `node scripts/links.mjs run [흐름...]`. 실패한 흐름은 `links/config.json` 의 `retries` 만큼 다시 돈다. 결과는 `links/out/` 에 node 의 junit 보고서(`attempt-<n>.xml`, 시도마다 하나)와 `summary.json` 으로 남는다 |
| 연결 테스트 고르기 | `node scripts/links.mjs pick --base <기준>` 은 한 줄에 하나씩 `RUN <흐름>`, 넓혔으면 `WIDEN <까닭>` 뒤에 모든 흐름의 `RUN`, 건너뛰면 `SKIP <흐름> <까닭>` 을 찍는다. 바뀐 파일 → `testing/areas.json` 의 영역 → 그 영역의 지도 줄 → 그 줄을 `확인하는 줄`·`입력` 에 적은 흐름 순으로 고르고, `links/inputs.json` 에 적힌 파일도 읽는다. 영역·지도·`inputs.json` 은 기준과 바뀐 뒤 두 판으로 각각 골라 합친다. 고르기 스크립트는 기준 커밋의 것으로 돈다(기준에 없으면 이 트리의 것). 잠금 파일·`package.json`·영역도 선언도 소유하지 않은 파일·기준 커밋을 못 찾을 때는 넓힌다. `scripts/`, `.github/` 만 바뀌면 흐름을 돌리지 않는다 |
| 연결 테스트 고르고 돌리기 | `node scripts/links.mjs run --base <기준>`. CI 는 `origin/main`, 로컬은 `main` 처럼 기준만 다르다. 고른 것이 0개면 "돌 것 없음"(통과 아님)이고 `links/out/summary.json` 의 status 는 `nothing-to-run` 이다 |
| 지도 | `testing/maps/*.md`. 영역은 `testing/areas.json`, 흐름이 읽는 파일 선언은 `links/inputs.json`, 승인한 예외는 `testing/exceptions.md` |
| 대조 | `node scripts/check-map.mjs` |
| 테스트가 읽지 않는 파일 | `README.md`, `TESTING.md`, `docs/**`, `eslint.config.js`, `testing/exceptions.md`, `links/records/**`, `packages/*/test/**` (고르기의 같은 목록은 `scripts/links-pick.mjs` 의 `unread`) |

- 패키지 테스트·타입 검사·연결 테스트는 돌 때마다 `.runlog.jsonl` 에 한 줄씩 남는다.
- CI(`.github/workflows/ci.yml`)가 PR 마다 단위 테스트 고르기·대조·바뀐 것과 이어진 연결 테스트(`run --base origin/main`)를 돌린다. 연결 테스트 결과(`links/out/`)는 CI 아티팩트로 남는다.
- `links/records/last-run.json` 은 CI 가 main 에서 연결 테스트를 돌릴 때 흐름마다 불러온 소스 파일을 node 커버리지에서 뽑아 남긴 것이다.
- 로컬에서 PR 올리기 전에는 `node scripts/links.mjs run --base main` 으로 CI 와 같은 고르기를 돌린다(커밋 안 한 변경도 본다). 편집 중에는 새로 쓰거나 고친 흐름만 `run <흐름>` 으로 돌린다.
- 흐름이 새 진입점을 거치게 되면 그 줄의 이름을 지도의 `확인하는 줄`·`입력` 에 적는다. 빠지면 그 줄이 바뀐 변경에 그 흐름이 골라지지 않는다.
