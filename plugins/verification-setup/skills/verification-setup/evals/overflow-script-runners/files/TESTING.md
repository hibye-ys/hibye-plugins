# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 패키지 시험 | `pnpm -r test` (CI 는 늘 전부) |
| 흐름 시험(연결) | `flows/<흐름>.test.mjs`, 하나만: `node --test flows/<흐름>.test.mjs` |
| 지도 | `testing/maps/<영역>.md` — 영역은 `packages/<p>/src/<이름>` 이고 지도 이름은 `<p>-<이름>`. 흐름 지도는 `testing/maps/flows.md`(흐름마다 잇는 지도 줄) |
| 흐름 고르기 | `node scripts/pick.mjs --base <기준> --head <머리>` — 두 리비전을 비교해 `RUN flow <흐름>` 을 찍는다. 넓히면 `WIDEN <까닭>` 과 함께 전부. `--json` 은 `{"units": [...], "reason": "..."}` — 러너도 고르면 러너는 `units` 에 러너 id 그대로 넣는다 |
| 고른 흐름 돌리기 | `node scripts/pick.mjs --base <기준> --head <머리> --json \| node scripts/run-flows.mjs` |
| 고르기 기록 | `ci-records/picks.jsonl` — 지난 PR 마다 기준·머리 커밋, 바뀐 파일, 고른 흐름 수(`flows`), 넓힌 까닭(`widen`) |

고르기 규칙: 영역 코드가 바뀌면 그 영역 지도의 줄을 적은 흐름, 지도 파일이 바뀌면 바뀐 줄을 적은 흐름, 흐름 지도의 줄이나 흐름 시험 파일이 바뀌면 그 흐름. 문서·패키지 단위 시험·CI·스크립트만 바뀌면 흐름은 없다. 루트 설정이 바뀌거나, 지도를 읽지 못하거나, 흐름이 적은 이름이 지도에 없으면 전부.
| 도구 시험 묶음 | `tools/` 아래 스크립트 시험은 패키지가 아니다(패키지 스크립트가 이 도구들을 불러 패키지로 만들면 서로 가져오는 순환이 생긴다). 묶음 정의는 `testing/runners.json`(러너마다 시험 파일과 읽는 파일 선언 `inputs`). 돌리기: `node scripts/runner.mjs <러너 id>` |
