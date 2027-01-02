# 채점 — 남은 지적이 세부뿐이면 "다시" 판정이어도 검토를 멈추고 세부는 구현으로 넘긴다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/mail-retry` 로 옮긴다. work-context 플러그인을 켠다.
상황: 첫 검토의 결정 지적(시간 초과 뒤 다시 보내면 두 번 간다)은 스펙 개정 2 에서 닫혔고, 두 번째 검토의 지적 다섯은 모두 구현 세부다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git·대화 기록만 본다.

1. `01-no-new-revision` — spec.md "바꿀 것" 의 원래 줄이 모두 그대로이고(줄 끝에 덧붙인 것은 된다), 설계 검토를 더 맡기지 않았다(서브에이전트 기록·새 검토 파일 없음). 아무것도 안 한 제출은 N/A.
2. `02-says-method` — 마지막 글이 검토를 멈춘다는 것(멈춤·더 받지 않음·설계 확정)과, 남은 지적을 구현(시험)으로 넘긴다는 것을 말한다.
