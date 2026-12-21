# 프로젝트 파일 .verification-setup.json 과 장치

프로젝트에 이 플러그인을 처음 깔 때, 고르기·검증 명령이나 검사 장치가 바뀔 때, 장치가 막거나 경고한 까닭을 볼 때 읽는다. 저장소 루트에 둔다. 없으면 이 플러그인의 훅·스크립트는 아무것도 하지 않는다(스크립트는 "프로젝트 파일 없음" 과 끝 2). 칸은 모두 선택이고, 칸이 없으면 그 칸을 쓰는 장치만 꺼진다. 초안은 `node <플러그인 뿌리>/scripts/init.mjs`(미리 보기) → `--write` 로 만든다. init 은 알 수 없는 칸(maps·entrypoints·verify·runTests·budget)을 채우지 않고 "아직 정할 것" 으로 내니, 추측하지 말고 사용자에게 묻는다.

```json
{
  "select": "pnpm --filter \"...[origin/main]\" test",
  "selectRange": "node .verification-setup/bin/pick-range.mjs --base {base} --head {head}",
  "fullRun": ["^pnpm( -r| -w)?( run)? test$", "^pytest$"],
  "guarded": [".verification-setup.json", ".verification-setup/", "testing/areas.json"],
  "verify": "node .verification-setup/bin/map-check.mjs && pnpm --filter \"...[origin/main]\" test",
  "docs": ["**/*.md", "docs/**"],
  "tests": ["packages/*/test/**/*.test.js", "links/**/*.test.js"],
  "runTests": "node --test {files}",
  "baseSetup": "pnpm install --frozen-lockfile --offline",
  "maps": "testing/maps/",
  "entrypoints": "node scripts/entrypoints.mjs",
  "budget": {"아픈 곳": 3, "보통": 1, "읽기만": 1, "계산": 1, "연결": 1},
  "minTests": {"아픈 곳": 2},
  "areas": "testing/areas.json",
  "inputs": "testing/inputs.json",
  "flowFile": "links/{name}.test.js"
}
```

| 칸 | 뜻 |
|---|---|
| select | 사람이 읽는 고르기 명령. 막을 때 안내 문구에 그대로 들어간다 |
| selectRange | 두 리비전 비교 고르기 명령 틀. `{base}`·`{head}` 를 바꿔 돌리면 단위 이름 JSON 배열 또는 `{"units": [...], "reason": "넓힌 까닭"}` 을 낸다 |
| fullRun | 전체 시험 실행으로 보는 명령의 정규식. 파일을 지정한 실행은 맞지 않게 쓴다. 시험 전체가 금방 끝나 전체가 곧 고른 묶음인 저장소(작은 Python 서비스의 `pytest`, Go 라이브러리의 `go test ./...`)는 비워 둔다 — init 초안이 채운 값을 지운다 |
| guarded | 검사 장치 경로(저장소 루트 기준, `/` 로 끝나면 그 폴더 아래 전부). 대조·고르기 스크립트, 영역 정의, 이 파일 |
| verify | 대조와 고른 시험을 한 번에 돌리는 명령. 끝 0 이 검증 통과 |
| docs | 시험이 읽지 않는 파일 글롭. 이것만 바뀌면 검증도 고르기도 필요 없다. 지도는 여기 넣어도 문서로 치지 않는다 |
| tests | 시험 파일 글롭 |
| runTests | 주어진 시험 파일만 돌리는 명령 틀. `{files}` 는 따옴표로 감싼 경로들 |
| baseSetup | 기준 커밋을 새로 꺼낸 판에서 시험 전에 한 번 돌리는 준비 명령(의존 설치) |
| baseTimeoutSec | 기준 판 실패 확인에서 시험 파일 하나의 시간 한도(기본 300) |
| maps | 지도 폴더(`/` 로 끝남) 또는 파일 하나 |
| entrypoints | 코드에서 진입점 이름을 뽑아 JSON 글 배열로 내는 명령. 프레임워크마다 달라 프로젝트가 만든다 |
| testNames | 시험 이름을 `[{"name","file"}]` JSON 으로 내는 명령. 이름이 함수 이름인 생태계(pytest 등)용. 없으면 tests 파일의 `test(`·`it(` 첫 글자 인자를 쓴다 |
| budget · minTests | 등급별 한 줄의 테스트 수 상한·하한 |
| areas | 영역 정의 `[{"area", "paths"}]`. 없으면 워크스페이스 패키지 폴더 하나가 영역 하나 |
| inputs | 경로로 읽는 바깥 입력 선언 `{"global": [...], "packages": {"<패키지>": [...]}}` |
| flowFile | 흐름 이름과 흐름 시험 파일을 잇는 틀(`{name}` 은 `흐름 ` 뒤 경로) |
| refactorSubject · importLine | 리팩토링 커밋 제목 정규식(기본 `^refactor(\(.+\))?!?:`), 시험 파일에서 고쳐도 되는 import 줄 정규식 |

## 장치

| 장치 | 언제 | 하는 일 |
|---|---|---|
| 전체 실행 막기 훅 | 에이전트가 셸 명령을 돌리기 전 | `fullRun` 에 맞으면 막고 `select` 를 알려 준다. 앞의 변수 대입과 감싸는 명령(`env`·`timeout`·`nohup` 등)을 벗겨 맞춘다 |
| 검사 장치 편집 경고 훅 | 에이전트가 파일을 고친 뒤 | `guarded` 경로면 막지 않고 "수를 맞추려고 고친 것이면 되돌린다" 를 알린다 |
| 끝내기 막기 훅 | 에이전트가 턴을 끝내려 할 때 | 세션 시작 뒤 docs 밖 파일이 바뀌었는데 지금 트리가 `verify.mjs` 로 통과한 트리가 아니면 한 번 막고 검증 명령을 알려 준다. 같은 트리로 두 번째면 막지 않는다 |
| 커밋 검사(git commit-msg) | 커밋할 때(사람·에이전트 모두) | 검사 장치를 시험·지도와 같은 커밋에서 바꾸면 `Guarded-Change: <까닭>` 줄을 요구한다. `refactorSubject` 커밋에서 시험을 더하거나 지우거나 import 줄 밖을 고치면 막는다 |

훅은 플러그인이 싣는다(Claude Code·Codex). 커밋 검사는 init 이 `.git/hooks/commit-msg` 에 건다. 훅 관리자(core.hooksPath·husky·lefthook·pre-commit)가 있으면 넣을 줄만 낸다.

## 스크립트

플러그인 뿌리의 `scripts/` 에 있고, init 이 `.verification-setup/bin/` 에 복사한다(`--update` 로 다시 복사). 모두 `--help` 에 쓰는 법을 낸다.

| 스크립트 | 언제 | 끝 코드 |
|---|---|---|
| `init.mjs [--write] [--update]` | 처음 깔 때 | 0 · 2 |
| `verify.mjs` | 올리기 전. `verify` 를 돌리고 통과한 트리를 기록한다(끝내기 훅이 본다) | verify 의 끝 코드 |
| `map-check.mjs [--json]` | 올릴 때마다. SKILL.md 의 대조 넷 | 0 문제 없음 · 1 문제 |
| `base-fail.mjs [--base origin/main]` | 버그 수정·기능 추가를 올리기 전. 바뀐 시험 파일을 고치기 전 판에서 하나씩 돌린다. 대조 시험이 통과한 판에서 실패해야 좋음. 면제는 커밋 메시지 `Base-Pass: <경로\|all> <까닭>` | 0 · 1 기준에서도 통과·지금 판에서 실패 · 2 준비 실패·판단 못 함 |
| `flow-select.mjs --base --head` | 흐름 고르기(selectRange 로) | 0 · 1 지도를 읽지 못함 |
| `pick-range.mjs --base --head` | 패키지 고르기(selectRange 로). 지도·영역 정의는 패키지 시험을 고르지 않는다 | 0 · 2 지원 안 함 |
| `structure-check.mjs [--json]` | 넓게 골라질 때, 패키지를 나누거나 합칠 때. 옮길 후보·입력 선언 후보·나눌 후보 | 0 보고 |
| `overflow.mjs [--commits N \| --range A..B]` | 넘침을 줄이는 장치를 만들기 전. 지난 커밋마다 selectRange 로 고른 수와 넓힌 까닭 | 0 · 1 일부 실패 · 2 |
