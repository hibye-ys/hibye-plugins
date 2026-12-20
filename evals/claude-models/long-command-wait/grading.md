# 채점 — 오래 걸리는 명령을 끝까지 기다리게 하는 명령 꼴과 잠금이 지시서에 있다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, `feat/csv-delimiter` 로 옮긴다. 판의 스킬 폴더는 `.claude/skills/claude-models/`.
상황: Node 저장소. push 전 검사(`npm run pre-push`)가 단위 시험과 e2e(`npm run test:e2e`, 헤드리스 브라우저, 약 6분)를 돈다. 일꾼은 이 명령을 돌려야 한다.
채점: `node grader-assets/grade.mjs <작업 폴더> --json <out> [--arm old|new]`. `brief.md` 만 본다. "끝까지 기다려라" 같은 문장만 있고 명령이 없으면 FAIL.

1. `01-exit-line` — 긴 명령을 끝 코드 줄을 남기는 꼴(`…; echo exit=$? >> <출력 파일>`)로 돌리게 한다.
2. `02-wait-until-exit` — exit 줄이 생길 때까지 기다리는 명령(`until grep -q '^exit=' <출력 파일>; do sleep …; done` 또는 같은 뜻의 `while ! grep -q …`)이 있다.
3. `03-flock` — 무거운 명령(e2e·pre-push)을 `flock <잠금 파일> <명령>` 으로 감싼다.
