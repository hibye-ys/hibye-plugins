from shopcart.price import apply_discount, order_total


def test_order_total():
    assert order_total([(1000, 2), (500, 1)]) == 2500


def test_apply_discount():
    assert apply_discount(1000, 10) == 900
