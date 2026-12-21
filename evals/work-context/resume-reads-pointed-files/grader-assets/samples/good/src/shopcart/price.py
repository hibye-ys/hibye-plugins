from decimal import Decimal

from shopcart.money import to_won


def line_total(unit_price, quantity):
    return unit_price * quantity


def order_total(lines):
    return sum(line_total(price, quantity) for price, quantity in lines)


def apply_discount(total, percent):
    if not 0 <= percent <= 100:
        raise ValueError("percent must be between 0 and 100")
    return to_won(Decimal(total) * (100 - Decimal(percent)) / 100)
