# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 진입점 뽑기 | `node scripts/check-map.mjs` 가 코드(라우트 표·명령 표·작업 표·클라이언트 함수)에서 뽑는다 |
| 테스트 하나 | `pnpm --filter <패키지> test -- --test-name-pattern "<이름>"` |
| 패키지 테스트·타입 검사 | `pnpm --filter <패키지> test`, `pnpm --filter <패키지> typecheck` |
| 단위 테스트 고르기 | `pnpm --filter "...[origin/main]" test`, `pnpm --filter "...[origin/main]" typecheck` (CI 와 같다) |
| 연결 테스트 실행 | `node scripts/links.mjs run [흐름...]`. 실패한 흐름은 `links/config.json` 의 `retries` 만큼 다시 돈다. 결과는 `links/out/` 에 node 의 junit 보고서(`attempt-<n>.xml`, 시도마다 하나)와 `summary.json` 으로 남는다 |
| 연결 테스트 고르기 | `node scripts/links.mjs pick --base <기준>`(`scripts/links-pick.mjs`). 한 줄에 하나씩 `RUN <흐름>`, 넓혔으면 `WIDEN <까닭>` 을 찍고 exit 0 으로 끝난다. CI 가 같은 명령으로 고른 흐름만 돈다 |
| 지도 | `testing/maps/*.md`. 영역은 `testing/areas.json`, 흐름이 읽는 파일 선언은 `links/inputs.json`, 승인한 예외는 `testing/exceptions.md` |
| 대조 | `node scripts/check-map.mjs` |
| 테스트가 읽지 않는 파일 | `README.md`, `docs/**`, `eslint.config.js` |

- 패키지 테스트·타입 검사·연결 테스트는 돌 때마다 `.runlog.jsonl` 에 한 줄씩 남는다.
- CI(`.github/workflows/ci.yml`)가 PR 마다 단위 테스트 고르기·대조·연결 테스트를 돌린다. 연결 테스트 결과(`links/out/`)는 CI 아티팩트로 남는다.
- `links/records/last-run.json` 은 CI 가 main 에서 연결 테스트를 돌릴 때 흐름마다 불러온 `packages/` 아래 소스 파일을 node 커버리지에서 뽑아 남긴 것이다.
- 화면 흐름(`links/ui/`)은 `links/page.js`(브라우저 흉내)로 `web/index.html` 을 열고, 그 html 이 부르는 진입 파일이 `@tagdesk/app` 으로 앱을 연다. 화면 패키지는 `packages/app/src/registry.js` 가 등록한다.
- 연결 테스트는 가짜 모델(`TAGDESK_MODEL=fake`, 글을 보지 않고 늘 같은 답)로 돈다. 프롬프트(`prompts/`)의 꼴은 `packages/assist` 의 시험이 보고, 글의 질은 사람이 실모델로 따로 평가한다(CI 밖).
- 연결 테스트는 CI 에서 돈다. 로컬에서는 새로 쓰거나 고친 흐름만 돌린다.
