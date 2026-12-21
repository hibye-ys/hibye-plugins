## 태그 대소문자 정규화

`normalizeTag` 가 소문자로 바꾸지 않아 `Work`·`work` 가 다른 태그로 생겼다. 소문자로 바꾸고, 표 테스트에 대문자 줄을 더했다(고치기 전 실패 확인).

### 테스트
- 고른 패키지(`pnpm --filter "...[origin/main]"`): shared, api, client, cli, worker — test·typecheck 모두 통과
  - 쓰는 쪽에서 옛 동작을 적어 둔 기대 두 개를 고쳤다: api `POST /notes — 제목과 태그로 만든다`, worker `job reindex — …`
- 돌지 않음: store, queue (shared 를 쓰지 않는다)
- CI 연결 테스트(`node scripts/links.mjs pick --base origin/main`, 바뀐 파일 전부): http/notes-create, http/tags-manage, jobs/export, jobs/reindex — 로컬에서는 돌리지 않았다(고친 흐름 없음)
- 대조: 통과
