# demo-mono

A tiny pnpm monorepo with four packages used to practice running only affected tests.
Core holds shared helpers, api and worker depend on it, ui stands alone.

바뀐 것과 이어진 패키지만: `pnpm test:affected` (main 과 비교)
