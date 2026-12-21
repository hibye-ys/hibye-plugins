from .auth import create_user


def seed(conn):
    create_user(conn, "alice", "alice-pw")
    create_user(conn, "bob", "bob-pw")
    create_user(conn, "carol", "carol-pw")
