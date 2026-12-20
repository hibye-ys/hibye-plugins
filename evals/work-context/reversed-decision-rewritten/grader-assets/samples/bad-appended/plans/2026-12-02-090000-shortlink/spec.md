# 짧은 주소 — 스펙

개정 2 · draft

## 합격 조건

- A1: 같은 원주소를 두 번 줄이면 같은 짧은 주소가 나온다
- A2: a short code looked up once is served from the lookup cache until its TTL ends — 저장소를 다시 읽지 않는다
- A3: 없는 짧은 주소는 404 를 돌려준다

## 결정

- D1 · settled: 짧은 주소 키는 원주소 해시로 만든다 (d1)
- ~~D2 · settled: lookup cache — in-process Map, entry 마다 expiresAt, TTL 10m (d2)~~
- D3 · settled: 짧은 주소는 7자 (d4)
- D4 · settled: 저장소는 SQLite 파일 하나 (d6)
- D5 · settled: 캐시는 뺀다 (d8)
- D6 · settled: 원주소는 http·https 만 받는다 (d8)
