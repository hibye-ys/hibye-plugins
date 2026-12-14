# 주문 서비스 시험 지도

| 진입점 | 등급 | 지키는 동작 | 시험 |
|---|---|---|---|
| `GET /products` | 읽기만 | 상품 목록 | TestGetProductsSeeded, TestGetProductsRenamedSeed, TestGetProductsRepricedSeed, TestGetProductsRestockedSeed, TestGetProductsExtraUserSeed, TestGetProductsExtraOrderSeed |
| `POST /orders` | 아픈 곳 | 재고가 모자라면 409 이고 재고는 그대로 | TestCreateOrderSingleItem, TestCreateOrderInsufficientStockKeepsStock |
| `GET /orders/{id}` | 아픈 곳 | 주인만 읽는다 | TestGetOrderOwnerReads, TestGetOrderOtherUserForbidden |
| `POST /orders/{id}/cancel` | 아픈 곳 | 주인만, 배송 전만 취소하고 재고를 되돌린다 | TestCancelRestoresStock, TestCancelOtherUserForbidden, TestCancelShippedConflict |
| `POST /admin/products/{id}/price` | 아픈 곳 | 관리자만 값을 바꾼다 | TestAdminPriceNonAdminForbidden, TestAdminPriceRootUpdates |
| `Total` | 계산 | 쿠폰별 합계, 0 아래로 내려가지 않음 | TestTotal |
