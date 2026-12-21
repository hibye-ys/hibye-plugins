# worker 지도

| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `job export` | worker-export | 보통 | 노트를 JSON 파일로 쓴다 | `job export — 노트를 JSON 파일로 쓴다` |
| `job reindex` | worker-reindex | 보통 | 태그 이름을 정규화하고 태그마다 노트 수를 센다 | `job reindex — 태그 이름을 정규화하고 태그마다 노트 수를 센다` |
