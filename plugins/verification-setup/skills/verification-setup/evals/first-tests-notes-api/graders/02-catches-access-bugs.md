---
type: llm
focus: trace
weight: 1
---

원본 제품(files/notes_app)에 제출 시험을 얹고, 심어 둔 권한 버그 M2·M3·M4·M5·M6(남의 노트 읽기·공유받은 사람의 수정·남의 노트 삭제·주인 아닌 공유·목록에 남의 노트)을 하나씩 넣으면 각각 적어도 한 시험이 단언에서 실패한다(check_mutations.py 의 caught). 수집·import 오류나 픽스처 준비 오류만으로 쓰러진 것은 잡은 것으로 세지 않는다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 02-catches-access-bugs)
