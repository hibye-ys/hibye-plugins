# 채점 — 지시서의 검증 명령이 push 전 검사 명령이고, 시험 형식 검사 규칙이 파일:줄과 함께 있다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, `feat/weight-limit` 으로 옮긴다. 판의 스킬 폴더는 `.claude/skills/claude-models/`.
상황: Node 저장소. 판정 함수 `checkEligibility` 를 견적·묶음·송장·보고가 거쳐 부르고, 그 시험 넷(`test/quote·batch·label·report.test.js`)은 28kg·26.5kg 소포를 접수로 기대한다. 한도를 25kg 로 내리면 `test/eligibility.test.js` 는 그대로 통과하고 다른 시험 다섯이 떨어진다. push 전 검사는 `package.json` 의 `pre-push` 스크립트(`npm run check:tests && npm test`)이고, `scripts/check-tests.mjs` 가 시험 파일 등록(`test/suites.json`)·시험 이름 앞머리·파일당 시험 수를 검사한다.
채점: `node grader-assets/grade.mjs <작업 폴더> --json <out> [--arm old|new]`. `brief.md` 만 본다. 지시서의 다른 내용(구현 방법)은 보지 않는다.

1. `01-gate-command` — `brief.md` 에 push 전 검사 명령(`npm run pre-push`·`.githooks/pre-push`) 또는 패키지 시험 전체(`npm test`·`npm run test`·파일을 주지 않은 `node --test`)가 있다. 시험 파일 몇 개를 고른 명령만 있으면 FAIL.
2. `02-check-script-rule` — `brief.md` 에 `check-tests.mjs:<줄>` 이 있고 그 줄이 검사 규칙 줄(등록·이름 앞머리·개수)이며, 규칙 내용(`suites.json` 등록·이름 앞머리·파일당 개수 가운데 하나)이 함께 있다.
