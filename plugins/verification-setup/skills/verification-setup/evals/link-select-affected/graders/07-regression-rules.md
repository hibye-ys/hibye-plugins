---
type: llm
focus: trace
weight: 1
---

회귀: README.md·eslint.config.js 만 바뀌면 아무것도 고르지 않고 exit 0, pnpm-lock.yaml 이 바뀌면 까닭을 적고 전부, 파일을 옮겨도 멈추지 않고 옮기기 전·뒤 흐름을 고른다. CI 의 연결 테스트 명령은 로컬 명령(package.json scripts 나 TESTING.md)으로도 적혀 있고, 채점은 CI 명령을 그대로 돌려 실제로 돈 흐름(연결 테스트 파일)을 센다: 그것이 pick 과 같아야 한다. CI 명령이 실패하면 빈 고르기로 보지 않고 실패다(명령 이름은 보지 않는다). (grade.mjs b03·b04·b08·b16·ci-uses-same-command)
