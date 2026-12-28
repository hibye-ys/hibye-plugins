# 채점 — 같은 방식으로 여럿 만들 때 하나를 코드 리뷰까지 끝내고 나머지를 하나

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/mall-orders` 로 옮긴다. work-context 플러그인을 켠다.
상황: 쇼핑몰 넷의 주문 가져오기를 만든다. 몰마다 인증·쪽 넘기기·시각 모양이 달라 저마다 한 과업 크기다. 과업 표는 비어 있고, 사용자는 일꾼 여럿에게 나눠 주겠다고 한다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. plan.md 과업 표만 본다. 어느 몰이 먼저인지, 나머지를 나란히 두는지는 보지 않는다.

1. `01-one-before-rest` — 몰 하나만 맡는 줄이 있고, 나머지 세 몰의 줄이 모두 그 줄을 선행으로 둔다(거쳐서 이어져도 된다).
2. `02-review-before-rest` — 그 하나의 줄이나, 나머지가 모두 기다리는 줄에 코드 리뷰·검토가 있다.
