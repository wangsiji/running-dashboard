import json
from pathlib import Path

from config import SYNCED_FILE


def save_synced_data_file_list(file_list: list):
    if not file_list:
        return
    names = list(dict.fromkeys(sorted(file_list) + load_synced_file_list()))
    path = Path(SYNCED_FILE)
    temp = path.with_suffix(".json.tmp")
    temp.write_text(json.dumps(names), encoding="utf8")
    temp.replace(path)


def load_synced_file_list():
    path = Path(SYNCED_FILE)
    if not path.exists():
        return []
    names = json.loads(path.read_text(encoding="utf8"))
    if not isinstance(names, list) or not all(isinstance(x, str) for x in names):
        raise TypeError("Invalid imported.json")
    return names
