def line_total(unit_price, quantity):
    return unit_price * quantity


def order_total(lines):
    return sum(line_total(price, quantity) for price, quantity in lines)
