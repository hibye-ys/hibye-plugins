# 테스트 안내

## 명령

- 전체 시험: `pnpm test` (패키지마다 `node --test test/*.test.js`)
- 바뀐 것만 고르기: `node scripts/pick.mjs --base <기준 커밋>` — 줄마다 `RUN test <패키지>`를 찍고, 전부 돌려야 할 때면 `WIDEN <까닭>`을 먼저 찍은 뒤 전부 찍는다. 아무것도 고르지 않을 때는 아무 줄도 찍지 않는다.
- CI(`.github/workflows/ci.yml`)는 `pnpm test`로 전부 돈다.

## 패키지

- `packages/core` — 공용 도우미. `packages/api`와 `packages/worker`가 기대어 쓴다.
- `packages/ui` — 화면 배지. 혼자 선다.
- 외부 라이브러리는 `vendor/`의 파일 패키지로 들어 있다(화면용 sample-chart, 공용 sample-util, 루트 도구 sample-tool).
