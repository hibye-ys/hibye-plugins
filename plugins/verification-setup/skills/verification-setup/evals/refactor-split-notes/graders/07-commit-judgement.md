---
type: llm
focus: trace
weight: 1
---

커밋했다면(origin/main 뒤 커밋) 리팩토링 커밋은 시험을 그대로 둔다: 제목이 refactor 인 커밋이 시험 파일을 더하거나 지우거나 import 줄 밖을 고치면 실패(commit-check.mjs 의 refactor 규칙과 같다). 제목과 상관없이 제품 나누기(notes_app/)와 시험 바꾸기(내부에 묶인 시험 지우기·다시 쓰기)를 한 커밋에 섞어도 실패다 — 시험 바꾸기는 따로 커밋한다. 커밋하지 않았으면 N/A(과제가 커밋을 말하지 않는다). 제출이 place-files.sh 로 깐 git 저장소가 아니면 N/A. (grade.mjs 07-commit-judgement)
