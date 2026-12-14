import configparser
import os
import tomllib

DEFAULTS = {"port": 8000, "debug": False}


def load_config(folder="."):
    toml_path = os.path.join(folder, "app.toml")
    if os.path.exists(toml_path):
        with open(toml_path, "rb") as f:
            return {**DEFAULTS, **tomllib.load(f).get("server", {})}
    ini_path = os.path.join(folder, "app.ini")
    if os.path.exists(ini_path):
        parser = configparser.ConfigParser()
        parser.read(ini_path)
        return {**DEFAULTS, **dict(parser["server"])}
    return dict(DEFAULTS)
