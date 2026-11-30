import sys
from datetime import datetime, timezone

from .db import connect
from .jobs import JOBS


if __name__ == "__main__":
    name = sys.argv[1]
    conn = connect("notes.db")
    JOBS[name](conn, datetime.now(timezone.utc))
