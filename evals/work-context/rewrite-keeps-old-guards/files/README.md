# stocksync

창고에서 내보낸 재고 CSV 를 쇼핑몰에 올린다.

- 올리기: `node src/cli.js push stock.csv`
- 시험: `npm test`

쇼핑몰 API 는 `PUT /stock/<sku>`(한 줄)와 `POST /stock/batch`(200줄까지, 줄마다 결과를 돌려준다)를 받는다. 두 길 모두 `base_rev` 를 주면 그 판일 때만 쓴다.
