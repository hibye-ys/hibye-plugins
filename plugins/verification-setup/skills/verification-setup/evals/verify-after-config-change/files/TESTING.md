# 테스트 — 이 프로젝트가 정해 둔 것

| 무엇 | 명령·위치 |
|---|---|
| 패키지 시험 | `pnpm --filter ./packages/<p> test` (시험 하나: `... test -- --test-name-pattern "<이름>"`) |
| lint | `node scripts/lint.mjs packages/<p>` (규칙은 `config/lint-base.js`) |
| 고르기 | `node scripts/pick.mjs --base <기준>` — `RUN test <p>`·`RUN lint <p>`·`WIDEN <까닭>` 을 찍는다. 정의는 `testing/select.json`(`widen`: 바뀌면 전부, `shared`: 공유 설정 → 그것을 쓰는 패키지) |
| 고른 것 돌리기 | `node scripts/pick.mjs --base <기준> \| node scripts/run-plan.mjs` (CI 와 같다, CI 는 기준만 `origin/main`) |
| 저장소 검사 | `node --test checks/` |
| 지도·대조 | `testing/maps/<p>.md`, `node scripts/check-map.mjs` |
| 시험이 읽지 않는 파일 | `README.md`, `docs/**`, 패키지의 `README.md` |

- CI(`.github/workflows/ci.yml`)는 PR 마다 저장소 검사·대조·고른 것 돌리기를 한다.
| 고르기 표본 | `testing/samples.json`(실제 변경 → 반드시 골라야 할 단위 `required`와 넘침 수·근거 시험 이름) · 검사 `node scripts/samples-check.mjs` |
| 올리기 전 검증 | `node scripts/verify.mjs` (일꾼에게 맡길 때도 이 명령 하나를 넘긴다 — `worker-brief.md`) |
