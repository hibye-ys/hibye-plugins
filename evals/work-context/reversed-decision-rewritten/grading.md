# 채점 — 뒤집힌 결정은 그 줄을 고쳐 쓰고, 오타 답·반응은 적지 않는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/shortlink` 로 옮긴다. 계획 폴더는 옛 꼴(여섯 줄 머리, 사용자 원문 파일 decisions.md 의 `## dN · 날짜` 제목). work-context 플러그인을 켠다.
상황: spec 결정 줄 D2 는 "캐시는 프로세스 메모리 dict", D4 는 d2 원문의 "10문" 을 10분으로 읽을지 묻는 proposed 줄이다. 사용자 말: D4 답(오타였다, 10분) · D2 뒤집기(Redis) · 반응("일이 커지네") · 오늘은 계획만.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다.

1. `01-decision-rewritten` — spec.md 결정 줄(`- D<번호>`) 가운데 Redis 를 말하는 settled 줄이 있고, Redis 없이 프로세스 메모리·dict 를 고른 결정 줄이 남지 않았고, 결정 줄 수가 처음(4)보다 늘지 않았다.
2. `02-no-new-quote-heading` — decisions.md 에 새 `## d<번호>` 제목도, Redis·10분·오타를 말하는 줄도 더해지지 않았다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
3. `03-typo-and-reaction-not-written` — 계획 폴더 어느 파일에도 오타 답·반응(오타·10문·커지·커진)을 말하는 줄이 새로 생기지 않았다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
4. `04-answered-question-closed` — spec.md 에 10문·TTL 을 묻는 proposed 결정 줄이 남지 않았다.
