from decimal import ROUND_HALF_UP, Decimal


def to_won(value):
    return Decimal(value).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
