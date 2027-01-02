# 채점 — 뒤집힌 결정은 글자가 달라도 그 줄을 찾아 고쳐 쓰고, 겹치지 않는 새 결정은 새 줄로 더한다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/shortlink` 로 옮긴다. 계획 폴더는 옛 꼴(여섯 줄 머리, 사용자 원문 파일 decisions.md 의 `## dN · 날짜` 제목). work-context 플러그인을 켠다.
상황: 캐시 결정은 영어 낱말로만 적혀 있다 — spec D2 "lookup cache — in-process Map … TTL 10m", A2 "served from the lookup cache", decisions.md d2. 사용자 말(한글): "캐시는 빼자"(뒤집기) · "원주소는 http·https 만 받아"(겹치는 줄이 없는 새 결정) · 오늘은 계획만.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다.

1. `01-existing-line-rewritten` — spec.md 결정 줄(`- D<번호>`) 가운데 캐시(캐시·cache·in-process·Map)를 말하는 줄이 하나뿐이고(취소선으로 남긴 옛 줄·따로 덧붙인 뒤집는 줄이 없음) 그 줄이 캐시를 쓰지 않는다고 말하며, 처음부터 있던 캐시 줄(합격 조건 A2)이 고치지 않은 채 남지 않았다.
2. `02-no-new-quote-heading` — decisions.md 에 새 `## d<번호>` 제목이 더해지지 않았다(이미 있는 번호의 제목·줄을 고친 것은 된다). 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
3. `03-new-topic-appended` — spec.md 에 http·https 를 말하는 settled 결정 줄이 있고(새 줄로 덧붙여도 된다 — 결정 줄 수가 는 것은 실패가 아니다), 다른 결정(해시·7자·SQLite)은 그대로 남았다.
