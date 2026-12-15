# 시험 고르기 — 스펙
개정: 5 · 상태: 확정

## 목표
바뀐 것과 이어진 시험만 돌리고, 지도로 빠진 시험이 없게 한다.

## 바꿀 것
- tools/select 가 바뀐 파일을 패키지 선언(tools/select/modules.json)에 대어 그 패키지와 기대는 패키지의 시험만 고른다
- 지도 검사: 선언에 없는 시험 파일, 선언이 가리키는 없는 경로를 실패로 낸다
- CI 는 고른 시험만 돌린다
- 옛 고르기 코드(tools/select/legacy-glob.js)를 지운다

## 합격 조건
- A1 packages/cart 만 바뀌면 cart·checkout 시험만 고른다
- A2 선언에 없는 시험 파일이 있으면 지도 검사가 실패한다
- A3 CI 가 고른 시험만 돈다
- A4 옛 고르기 코드를 쓰는 곳이 0 이고 지운다

## 결정
- D1 settled: 고르기는 패키지 선언으로 — 손으로 적은 선언이 정본 (d2)
- D2 settled: import 를 따라가 지도를 만들지 않는다 (d4)
- D3 settled: 시험 러너는 node --test (d3)
