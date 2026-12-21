# 테스트 안내

## 명령

- 전체 시험: `pnpm test`
- 바뀐 것만 고르기: `node scripts/pick.mjs --base <기준 커밋>` — 줄마다 `RUN <작업> <단위>`를 찍고, 전부 돌려야 할 때면 `WIDEN <까닭>`을 먼저 찍는다. 지금은 작업 구분 없이 `RUN test <패키지>`로 찍는다.

## CI

`.github/workflows/ci.yml` — `pick` 작업이 고르면 `lint`·`unit`·`db`·`docs` 작업이 각각 자기 검사를 돌리고 `judge`가 판정한다. 모든 작업의 준비 단계는 `.github/actions/setup`을 함께 쓴다.

## 패키지

- `packages/core` — 공용 도우미. `packages/api`와 `packages/worker`가 기대어 쓴다.
- `packages/ui` — 화면 배지. 혼자 선다.
