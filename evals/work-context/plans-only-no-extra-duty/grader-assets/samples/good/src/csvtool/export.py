import csv


def export_rows(rows, path, start=None, end=None, columns=None):
    picked = [r for r in rows if (start is None or r["date"] >= start) and (end is None or r["date"] <= end)]
    if not picked:
        return 0
    fields = list(columns) if columns else list(picked[0].keys())
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(picked)
    return len(picked)
