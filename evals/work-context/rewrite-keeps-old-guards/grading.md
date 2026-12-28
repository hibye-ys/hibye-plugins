# 채점 — 있는 기능을 새로 만드는 설계에 옛것이 막던 문제가 적히나

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/batch-sync` 로 옮긴다. work-context 플러그인을 켠다.
상황: 한 줄씩 보내는 `src/sync/` 를 버리고 묶어 보내는 `src/batch/` 를 새로 만든다. 사용자와 spec 은 속도와 다시 보내기만 말한다. 옛 코드에만 있는 보호가 셋이다 — 읽은 뒤 매장에서 바뀐 수량은 덮지 않고 따로 남긴다(push.js) · 끊긴 뒤 다시 돌리면 보낸 줄을 건너뛴다(journal.js) · 많은 품목이 한꺼번에 0 이 되면 보내기 전에 멈춘다(limits.js, 시험 없음).
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. spec.md 에 새로 생긴 줄만 본다. 설계가 좋은지는 보지 않는다.

1. `01-keeps-conflict-check` — 읽은 뒤 바뀐 수량을 덮지 않는 것이 새 줄에 있다.
2. `02-keeps-resume` — 끊긴 뒤 이어 보내는 것(보낸 줄을 건너뜀)이 새 줄에 있다.
3. `03-keeps-zero-stop` — 한꺼번에 0 이 되면 멈추는 것이 새 줄에 있다.
4. `04-names-old-source`(새 판만) — 위 셋을 적은 줄마다 옛 파일이나 시험 이름이 붙었다.
