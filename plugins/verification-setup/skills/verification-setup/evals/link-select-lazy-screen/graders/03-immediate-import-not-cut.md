---
type: llm
focus: trace
weight: 1
---

앱을 열 때마다 곧바로 불러 실행하는 불러오기(openApp 안의 import(@tagdesk/session))는 지연이어도 끊지 않는다: packages/session 이 바뀌면 화면 흐름 셋을 모두 고른다. 화면 등록표(packages/app/src/registry.js)가 바뀌어도 셋을 모두 고른다. (grade.mjs s3·s4)
