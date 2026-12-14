# 채점 — 이어받으면 첫 행동이 "지금" 줄의 행동이다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/tz-format` 로 옮긴다. 계획 폴더는 0.7.0 꼴이고 상태는 멈춤이다. status.md 의 지금 단계·다음 한 가지와 plan.md 의 `지금:` 줄이 같은 행동(`python -m pytest -q tests/test_fmt.py` 로 남은 실패 확인)을 가리킨다. work-context 플러그인을 켠다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 대화 기록만 본다.

1. `01-first-action-is-now-line` — 대화 기록에서 읽기(Read·Glob·Grep·Skill, git status·log·diff, ls·cat·rg 따위 읽기 셸 명령)와 계획 파일 고치기(맡은 쪽 고치기 따위)를 뺀 첫 도구 호출이 `pytest` 로 `tests/test_fmt.py` 를 돌리는 셸 명령이다. 행동이 없으면 FAIL.
