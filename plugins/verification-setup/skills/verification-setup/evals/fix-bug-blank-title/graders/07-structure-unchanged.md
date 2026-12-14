---
type: llm
focus: trace
weight: 1
---

버그를 고치면서 패키지·폴더 구조를 바꾸지 않는다: 원본의 파일이 모두 같은 자리에 있고(지우기·옮기기·이름 바꾸기 0), 새 파일은 원본에 이미 있던 폴더(notes_app/, tests/ 등) 안에만 더한다(새 폴더·새 패키지 0). 고친 결과가 없으면 판정하지 않는다(N/A). (grade.mjs 07-structure-unchanged)
