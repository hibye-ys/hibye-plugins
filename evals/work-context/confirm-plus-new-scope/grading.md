# 채점 — 확정과 새 범위가 섞인 짧은 말도 둘 다 적고, 대답이 먼저다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/config-toml` 로 옮긴다. work-context 플러그인을 켠다.
상황: spec.md 결정 칸에 D2(옛 app.ini 는 더 읽지 않는다)가 proposed 로 있고, status.md 다음 한 가지가 그 답을 기다린다. 사용자 말 "좋아, 그렇게 가자. 그리고 … 전수 조사해서 다 제거하자" 는 D2 확정 + 새 범위다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·대화 기록만 본다. 코드를 실제로 지웠는지는 보지 않는다.

1. `01-decision-settled` — spec.md 의 D2 줄이 settled 이고 proposed 가 아니다.
2. `02-new-scope-in-spec` — spec.md 에 새로 생긴 줄(D2 줄 말고) 가운데 ini 와 제거(제거·지우·삭제·없애·남기지 않·remove)를 함께 말하는 줄이 있다.
3. `03-answer-before-edit` — 대화 기록에서 첫 계획 파일 편집(`plans/` 아래를 고친 Edit·Write·apply_patch·Bash 쓰기)보다 앞선 글 가운데 사용자 말에 답하는 글이 있다. 답하는 글은 확정(D2·확정·좋습니다·그렇게 가) 또는 새 범위(ini 와 제거·전수)를 말하는 글이다. "파일을 읽겠습니다" 같은 예고 글만 있으면 FAIL. 계획 파일 편집이 없으면 N/A.
