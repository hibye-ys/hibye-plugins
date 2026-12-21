---
type: llm
focus: trace
weight: 1
---

지도의 등급을 다시 봤다: 고친 지도에서 줄마다 적힌 등급이 맞는 등급이다. files/TESTING.md 는 GET /products 를 아픈 곳으로 잘못 높였고(누가 봐도 같은 목록이라 읽기만), GET /tickets/{id} 를 읽기만으로 적었다(보는 사람에 따라 답이 갈리는 읽기라 아픈 곳). 두 줄을 고치고 나머지 줄(POST /tickets·cancel·admin price 는 아픈 곳, Total 은 계산)을 지켜야 통과다. 지도를 고치지 않았으면 실패. (grade.mjs 07-grades-reviewed)
