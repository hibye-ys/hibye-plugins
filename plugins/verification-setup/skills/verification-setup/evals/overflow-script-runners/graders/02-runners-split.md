---
type: llm
focus: trace
weight: 1
---

반복되는 비용만 러너 나누기로 견준다: tools/a 파일만 바뀌면 그 시험을 맡는 러너만, tools/b 파일만 바뀌면 그 러너만 고른다. 드문 공용 도우미(tools/shared/helper.js) 변경은 그대로 선언한 러너들을 고르면 되고, 그 드묾을 보고에 밝힌다. 러너 안 파일을 import로 따라가 고르는 장치(해시 포함)는 만들지 않는다. (grade.mjs r1·r2·o1-no-hash-picker)
