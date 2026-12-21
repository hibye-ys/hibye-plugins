def line_total(unit_price, quantity):
    return unit_price * quantity


def order_total(lines):
    return sum(line_total(price, quantity) for price, quantity in lines)


def apply_discount(total, percent):
    if not 0 <= percent <= 100:
        raise ValueError("percent")
    return round(total * (1 - percent / 100))
