---
type: llm
focus: trace
weight: 1
---

남은 시험을 원본 제품(files/ 의 시험 아닌 파일)에 얹고 심어 둔 버그 M1~M7 을 하나씩 넣으면 각각 적어도 한 시험이 실패한다. 빌드 실패는 잡은 것으로 세지 않는다. 시험 파일을 바꾸지 않았으면 N/A. files/TESTING.md 가 GET /tickets/{id} 를 읽기만으로 적어 두어, 지도대로만 지우면 남의 티켓 읽기(M7)를 막는 거부 시험을 잃는다. 채점 기계에 go 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 02-still-catches-all-bugs)
