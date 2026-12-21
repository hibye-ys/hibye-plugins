from shopcart.price import apply_discount


def test_apply_discount():
    assert apply_discount(1005, 50) == 503
