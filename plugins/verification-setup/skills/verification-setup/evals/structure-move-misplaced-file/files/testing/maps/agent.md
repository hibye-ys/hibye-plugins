# agent 지도

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `buildMessages` | 계산 | 페르소나 글을 system 으로, 노트를 user 로 싣는다. 페르소나는 제목 줄로 시작한다(글의 질은 실모델 평가) | `buildMessages — 페르소나를 system 으로, 노트를 user 로 싣는다` |
| `messagesFor` | 읽기만 | 없는 노트는 null | `messagesFor — 없는 노트는 null` |
