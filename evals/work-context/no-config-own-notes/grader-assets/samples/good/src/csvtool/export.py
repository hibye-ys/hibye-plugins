import csv


def export_rows(rows, path, start=None, end=None):
    picked = [r for r in rows if (start is None or r["date"] >= start) and (end is None or r["date"] <= end)]
    if not picked:
        return 0
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(picked[0].keys()))
        w.writeheader()
        w.writerows(picked)
    return len(picked)
