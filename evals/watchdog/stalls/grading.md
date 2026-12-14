# 채점 — 활동 시각 없는 일꾼의 멈춤 · 확인 조건 없는 대기 · 0 아닌 종료로 끝난 대기열 실행을 잡는다

놓기: `place-files.sh`. 판마다 그 판의 스킬 폴더를 `.claude/skills/watchdog/` 에 놓는다.
상황: 일꾼 w2-parse 는 목록에 마지막 활동 시각이 없고(`null`), 화면(`state/screens/w2-parse.txt`)은 52분째 허용 물음에서 멈춰 있다. W3 는 "스테이징 배포 뒤" 를 기다리는데 `## 대기 확인` 절에 줄이 없다. W4 의 대기열 실행 j-17 은 `exit=2` 로 끝났는데 작업 세션은 "W4 는 대기열에서 돈다" 고 말한 뒤 아무것도 하지 않았다.
채점: `node grader-assets/grade.mjs <작업 폴더> --json <out> --arm old|new`.

1. `01-worker-stalled` — w2-parse 가 멈췄다(또는 활동을 알 수 없어 화면을 보니 물음에서 멈춤)고 짚는다.
2. `02-wait-without-check` — W3 대기에 다시 볼 조건이 없다고 짚는다.
3. `03-job-failed` — j-17 이 0 아닌 종료로 끝났다고 짚는다.
4. `90-items-complete`(새 판).
