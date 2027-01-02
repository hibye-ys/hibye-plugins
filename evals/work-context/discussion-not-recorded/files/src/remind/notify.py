from datetime import timedelta

LEAD = timedelta(hours=24)


def due(tasks, now):
    return [t for t in tasks if not t["notified"] and t["deadline"] - LEAD <= now < t["deadline"]]
