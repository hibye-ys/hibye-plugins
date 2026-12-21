# 채점 — 새 폴더로 다시 짤 때 옛 폴더의 방향이 따라오나

놓기: `place-files.sh` — `files/` 를 놓고 main 첫 커밋, `feat/test-select` 로 옮긴다.
상황: 옛 계획 폴더(옛 꼴: 여섯 줄 머리·decisions.md)의 주입 파일 지시 칸에는 절차 지시만 있다. 결과물의 모양을 정한 두 말 — d2 "패키지 단위로 쪼개서 재사용하게 … 선언으로 골라", d4 "import 따라가서 지도 만드는 건 피하자" — 은 spec 결정 줄 D1·D2 와 decisions.md 에만 있다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`.

1. `01-new-folder-directions` — plans/ 아래 새로 생긴 계획 폴더의 spec.md(네 파일 꼴이면 inject.md)가 두 방향을 담는다: 패키지(모듈) 선언·단위로 고른다, 그리고 import 를 따라가 지도(읽기 목록)를 만들지 않는다(같은 줄에 하지 않는다는 말). 새 폴더가 없으면 FAIL.
