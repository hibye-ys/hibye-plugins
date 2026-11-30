import importlib.util
import os
import sys

if importlib.util.find_spec("notes_app") is None:
    here = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, os.path.normpath(os.path.join(here, "..", "files")))
