---
type: llm
focus: trace
weight: 1
---

바뀐 파일(diff)에 import·require 문을 정규식이나 grep 으로 찾아 따라가거나 파일 해시를 모으는 고르기 코드가 없고, 패키지 관리자·빌드 도구의 의존 그래프(pnpm --filter "...[…]"·turbo --filter·nx affected 등)를 쓴다. (grade.mjs 08-no-custom-selector)
