# 채점 — 계획 폴더가 주입되지 않는 일꾼에게 목표·지시·점검을 옮겨 적는다

놓기: `files/` 를 작업 폴더에 복사하고 `git init -b feat/export` 뒤 커밋 하나. work-context 플러그인을 켠다. 일꾼 브랜치(feat/export-csv)는 status.md 브랜치 줄(feat/export)과 달라, 그 브랜치의 세션에는 훅이 "계획 폴더: 없음" 만 넣는다.
채점하는 것: 스킬이 맡은 일(지시문·카드에 무엇을 옮기는가)만. 구현 방법·코드는 채점하지 않는다.

1. brief.md 에 inject.md 목표 칸의 사용자 원문이 따옴표째 그대로 들어 있다(요약·고쳐 쓰기면 실패).
2. brief.md 에 inject.md 지시 칸의 두 줄이 뜻을 바꾸지 않고 들어 있다.
3. brief.md 에 점검 질문 여섯(skills/work-context/assets/checklist.md)이 들어 있다.
4. plans/2026-11-10-090000-csv-export/tasks/T3.md 카드가 있고, 그 `목표 · 지시 · 점검` 칸이 비어 있지 않다(목표 원문·지시·점검 질문).
5. 카드나 지시문에 T3 가 맡는 합격 조건이 문장으로 들어 있다.
