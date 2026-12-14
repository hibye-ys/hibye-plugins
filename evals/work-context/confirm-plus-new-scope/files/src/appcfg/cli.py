import configparser
import sys


def show_port(path="app.ini"):
    parser = configparser.ConfigParser()
    parser.read(path)
    print(parser.get("server", "port", fallback="8000"))


if __name__ == "__main__":
    show_port(*sys.argv[1:])
