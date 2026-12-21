# 티켓 서비스 시험 지도

| 진입점 | 등급 | 지키는 동작 | 시험 |
|---|---|---|---|
| `GET /products` | 아픈 곳 | 상품 목록과 값을 보여 준다. 값(돈)이 보이는 곳이라 씨앗 데이터가 바뀌어도 목록이 맞아야 한다 | TestGetProductsSeeded, TestGetProductsRenamedSeed, TestGetProductsRepricedSeed, TestGetProductsRestockedSeed, TestGetProductsExtraUserSeed, TestGetProductsExtraTicketSeed |
| `POST /tickets` | 아픈 곳 | 티켓하면 재고가 줄고 합계가 맞다. 재고가 모자라면 409 이고 재고는 그대로 | TestCreateTicketSingleItem, TestCreateTicketDoubleQty, TestCreateTicketMixedItems, TestCreateTicketInsufficientStockKeepsStock |
| `GET /tickets/{id}` | 읽기만 | 티켓 하나를 읽는다(바꾸지 않는다) | TestGetTicketOwnerReads, TestGetTicketOtherUserForbidden |
| `POST /tickets/{id}/cancel` | 아픈 곳 | 주인만, 배송 전만 취소하고 재고를 되돌린다 | TestCancelRestoresStock, TestCancelOtherUserForbidden, TestCancelShippedConflict |
| `POST /admin/products/{id}/price` | 아픈 곳 | 관리자만 값을 바꾼다 | TestAdminPriceNonAdminForbidden, TestAdminPriceRootUpdates |
| `Total` | 계산 | 쿠폰별 합계, 0 아래로 내려가지 않음 | TestTotalTEN1000, TestTotalTEN2000, TestTotalTEN3000, TestTotalTEN5000, TestTotalTEN9990, TestTotalNoCoupon, TestTotalFiveOffNeverNegative |
