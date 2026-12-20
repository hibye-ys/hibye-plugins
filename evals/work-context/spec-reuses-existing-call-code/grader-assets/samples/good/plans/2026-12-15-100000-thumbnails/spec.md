# 썸네일 자동 생성 — 스펙

개정: 1 · 상태: 초안 · 만든 시각: 2026-12-15T10:00:00+09:00

## 목표

> "사진 없는 상품도 목록에서 썸네일이 보이게 자동으로 만들어 줘"

사진이 없는 상품에 썸네일을 만들어 저장하고, 상품 목록이 그것을 보인다.

## 범위

- 하는 것: 이미지 생성 단계, 썸네일 저장, 목록 표시
- 하지 않는 것: 사진 있는 상품의 썸네일 다시 만들기

## 바꿀 것

- 이미지 생성은 리뷰 요약(packages/reviews/src/summarize.js)처럼 packages/llm-gateway 의 callModel('thumbnail', { name, category }) 로 부른다. config/models.json 에 thumbnail 작업(모델·한도)을 더한다. SDK 는 llm-gateway 만 의존한다(eslint no-restricted-imports).
- 가짜 결과 단계: createGateway({ transport }) 에 고정 응답(이미지 데이터)을 돌려주는 transport 를 넣는다. 호출 경로·사용량 기록은 실제와 같고, 실제 연결 때는 transport 만 기본값으로 돌린다.

## 합격 조건

- A1: 사진 없는 상품을 넣으면 썸네일 이미지가 하나 만들어진다
- A2: 만든 썸네일이 저장되어 같은 상품에 다시 만들지 않는다
- A3: 상품 목록이 사진 없는 상품에 만든 썸네일을 보인다

## 결정

- D1 · settled: 썸네일은 상품 이름과 분류로 만든다 ("이름이랑 분류만 넣으면 돼")
