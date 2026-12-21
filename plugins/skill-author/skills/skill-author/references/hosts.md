# 호스트별 평가 명령과 함정

언제 읽는지: 지금 쓰는 호스트에서 평가를 돌리기 직전. 판단 기준은 [evaluation.md](evaluation.md) 에 있고, 여기에는 실제로 돌려 확인한 명령만 둔다. 확인하지 않은 호스트는 "확인하지 않음" 으로 둔다.

어느 호스트든 평가에는 셋이 있어야 한다: 이 대화를 보지 않는 새 세션을 명령으로 띄우기, 그 세션에만 스킬 한 판을 놓기, 도구 호출이 남는 실행 기록. 셋이 되지 않으면 사람이 새 세션을 열어 과제를 주고 결과 폴더만 받아 채점한다.

## Claude Code

### `claude -p` 로 직접 돌리기

- 스킬 한 판을 작업 폴더의 `.claude/skills/<이름>/` 에 복사하고 `--setting-sources project,local` 로 돌린다. 사용자 설정의 전역 플러그인이 섞이지 않는다.
- 실행 기록은 `--output-format stream-json --verbose` 로 받는다.
- 작업 폴더를 `~/.claude/` 아래에 두지 않는다. 민감 파일로 보아 편집이 막히는데 세션은 끝 코드 0 으로 끝난다.
- 구독으로만 돌리려면 `ANTHROPIC_API_KEY`·`ANTHROPIC_AUTH_TOKEN` 을 환경에서 뺀다.

### `claude plugin eval` (2.1.354 에서 확인)

- 결과 보고서를 기본으로 claude.ai 에 올린다. 올리지 않으려면 `--no-publish` 를 준다.
- `--allow-tools Bash Write Edit` 를 주지 않거나 `socat` 이 없으면 아무 일도 못 하고 0점으로 끝난다.
- 샌드박스가 `/tmp` 를 읽기 전용으로 둔다. `TMPDIR` 을 홈 아래 폴더로 준다. 홈은 `PATH` 에 든 폴더만 보이므로, 쓰는 언어 도구의 뿌리 폴더를 `PATH` 에 넣는다.
- 준비 스크립트는 `NODE_ENV=production` 으로 돈다. 개발용 의존이 필요하면 설치 줄에 `NODE_ENV=development` 를 붙인다.
- 작업 폴더에 읽을 수 없는 자리표시 파일(`.bashrc` 등)이 생긴다. `git add -A` 와 모든 파일을 읽는 예제 스크립트가 여기서 멈춘다. 준비 스크립트가 `.git/info/exclude` 에 그 이름을 적고, 예제는 점 파일을 건너뛴다.
- `--case` 는 글롭 하나만 받는다. 스크립트 채점은 없으니 `--keep-temp` 로 남긴 작업 폴더를 밖으로 복사해 따로 채점한다.

## muse (1.5.1 에서 확인)

- 스킬 한 판을 작업 폴더의 `.agents/skills/<이름>/` 에 복사하고 `muse exec --json --workspace <폴더> --trust-workspace --no-foreign-personal-context --disable-approval --prompt-file <과제 파일>` 로 돌린다. `--trust-workspace` 가 없으면 작업 폴더의 스킬을 읽지 않고, `--no-foreign-personal-context` 는 다른 호스트의 전역 스킬·규칙이 섞이는 것을 막는다.
- 실행 기록은 표준 출력의 JSONL 이고, 마지막 답은 `run.terminal.completed` 줄의 `payload.text` 에 있다.
- 작업 폴더에 `AGENTS.md` 와 `CLAUDE.md` 가 함께 있으면 `CLAUDE.md` 를 읽지 않는다.

## Codex

확인하지 않음. 처음 돌리는 세션이 위 셋(새 세션 띄우기, 스킬 한 판 놓기, 실행 기록)을 어떻게 하는지 한 건으로 확인하고, 확인한 명령과 판 번호를 이 절에 적는다.
