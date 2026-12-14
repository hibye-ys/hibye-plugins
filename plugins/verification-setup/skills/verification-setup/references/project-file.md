# 프로젝트 파일 .verification-setup.json

프로젝트에 이 플러그인을 처음 깔 때, 고르기 명령이나 검사 장치가 바뀔 때 읽는다. 저장소 루트에 둔다. 없으면 이 플러그인의 훅과 넘침 측정 도구는 아무것도 하지 않는다.

```json
{
  "select": "node scripts/pick.mjs --base origin/main",
  "selectRange": "node scripts/pick.mjs --base {base} --head {head} --json",
  "fullRun": ["^pnpm( -w)? test$", "^pytest$"],
  "guarded": ["scripts/check-map.mjs", "testing/maps/"]
}
```

`selectRange` 는 `{base}`·`{head}` 를 리비전으로 바꿔 돌리면 고른 테스트 단위 이름 배열(또는 `{"units": [...], "reason": "넓힌 까닭"}`)을 JSON 으로 낸다. `fullRun` 은 정규식, `guarded` 는 저장소 루트 기준 경로(`/` 로 끝나면 그 폴더 아래 전부)다.

- 전체 실행 막기 훅: 에이전트가 `fullRun` 에 맞는 명령을 돌리려 하면 막고 `select` 를 알려 준다. 앞에 붙은 변수 대입과 감싸는 명령(`env`·`timeout`·`nohup` 등)을 벗겨 맞춘다. 파일을 지정한 실행은 맞지 않게 정규식을 쓴다.
- 검사 장치 편집 경고 훅: `guarded` 경로를 고치면 막지 않고 "수를 맞추려고 고친 것이면 되돌린다" 를 알린다.
- 넘침 측정: `node <플러그인 뿌리>/scripts/overflow.mjs [--commits N | --range A..B] [--json]` — 지난 커밋마다 `selectRange` 로 고르고, 고른 수와 넓힌 까닭·파일별 평균을 낸다.
