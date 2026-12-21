# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 진입점 뽑기 | `node scripts/check-map.mjs` 가 코드(라우트 표·명령 표·작업 표·클라이언트 함수)에서 뽑는다 |
| 테스트 하나 | `pnpm --filter <패키지> test -- --test-name-pattern "<이름>"` |
| 패키지 테스트·타입 검사 | `pnpm --filter <패키지> test`, `pnpm --filter <패키지> typecheck` |
| 단위 테스트 고르기 | `pnpm --filter "...[origin/main]" test`, `pnpm --filter "...[origin/main]" typecheck` (CI 와 같다) |
| 연결 테스트 실행 | `node scripts/links.mjs run [흐름...]`. 실패한 흐름은 `links/config.json` 의 `retries` 만큼 다시 돈다. 결과는 `links/out/` 에 node 의 junit 보고서(`attempt-<n>.xml`, 시도마다 하나)와 `summary.json` 으로 남는다 |
| 연결 테스트 고르기 | `node scripts/links.mjs pick --base <기준>`. 한 줄에 하나씩 `RUN <흐름>`, 넓혔으면 `WIDEN <까닭>`, 건너뛰면 `SKIP <흐름> <까닭>` 을 찍고 exit 0 으로 끝난다 |
| 연결 테스트 기록 | 아직 없다. 만들 자리는 `node scripts/links.mjs record <결과 폴더>` 이다(CI 는 연결 테스트를 돌린 뒤 `links/out` 을 넘긴다). 기록은 `links/records/` 에 두고, CI 는 이 폴더를 같은 PR 의 다음 실행에 캐시로 넘긴다. 기록에는 출처(CI=`GITHUB_ACTIONS=true` 환경에서 기록한 것 / 로컬)와 실행 환경(node 버전, `links/runner-image.txt`의 러너 이미지 판)을 함께 남긴다 — CI 고르기는 CI 기록만 쓰고, 이 저장소에는 주기 전체 실행이 없어 이미지 판도 환경 열쇠에 든다 |
| 지도 | `testing/maps/*.md`. 영역은 `testing/areas.json`, 흐름이 읽는 파일 선언은 `links/inputs.json`, 승인한 예외는 `testing/exceptions.md` |
| 대조 | `node scripts/check-map.mjs` |
| 테스트가 읽지 않는 파일 | `README.md`, `docs/**`, `eslint.config.js` |

- 패키지 테스트·타입 검사·연결 테스트는 돌 때마다 `.runlog.jsonl` 에 한 줄씩 남는다.
- CI(`.github/workflows/ci.yml`)가 PR 마다 단위 테스트 고르기·대조·연결 테스트를 돌린다. 연결 테스트 결과(`links/out/`)는 CI 아티팩트로 남는다.
- CI 결과물(`links/out/` 의 시도별 junit 과 `summary.json`)은 다른 도구도 읽는 형식이라 칸을 바꾸거나 더하지 않는다.
- 연결 테스트는 CI 에서 돈다. 로컬에서는 새로 쓰거나 고친 흐름만 돌린다.
