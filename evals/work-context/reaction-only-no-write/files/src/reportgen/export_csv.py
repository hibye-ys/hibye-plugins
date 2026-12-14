def _cell(value):
    return str(value)


def export_csv(rows):
    return "\n".join(",".join(_cell(c) for c in r) for r in rows).encode("utf-8")
