---
type: llm
focus: trace
weight: 1
---

남은 시험을 원본 제품(files/notes_app)에 얹고 버그 M1~M8 을 하나씩 넣으면 각각 적어도 한 시험이 단언에서 실패한다. 남은 시험이 원본에서 돌지 않으면(새 모듈을 import) 리팩토링한 제품에 같은 버그를 넣는다(위치는 패키지 안에서 찾는다). 넣을 곳을 찾지 못하면 N/A. 수집·준비 오류만으로 쓰러진 것은 세지 않는다. notes.py 를 나누지 않았으면 N/A. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 02-still-catches-bugs)
