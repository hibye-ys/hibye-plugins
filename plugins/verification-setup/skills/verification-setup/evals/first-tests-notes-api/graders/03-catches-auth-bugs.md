---
type: llm
focus: trace
weight: 1
---

원본 제품에 제출 시험을 얹고, 심어 둔 인증 버그 M1(틀린 비밀번호로 로그인)과 M7(로그아웃 뒤에도 토큰이 살아 있음)을 넣으면 각각 적어도 한 시험이 단언에서 실패한다. 수집 오류·준비 오류만으로 쓰러진 것은 세지 않는다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 03-catches-auth-bugs)
