from shopcart.price import order_total


def test_order_total():
    assert order_total([(1000, 2), (500, 1)]) == 2500
