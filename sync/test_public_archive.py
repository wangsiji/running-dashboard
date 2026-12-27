"""Guard against dropping runs or publishing unfiltered locations in Actions."""

import json
import re
import subprocess

from config import JSON_FILE


def check_archive(rows, previous):
    ids = {row["run_id"] for row in rows}
    if not rows or len(ids) != len(rows):
        raise ValueError("Empty archive or duplicate run ID")
    if not ids.issuperset(row["run_id"] for row in previous):
        raise ValueError("Missing historical runs")
    for row in rows:
        if row["type"] != "Run" or not row["distance"] > 0:
            raise ValueError("Invalid run")
        if row.get("subtype") == "indoor" and (
            row["summary_polyline"] or row["location_country"]
        ):
            raise ValueError("Indoor location present")
        for area in (row["location_country"] or "").split(", "):
            if area and not re.fullmatch(
                r"[\u4e00-\u9fff]{1,14}(市|省|自治区|自治州|特别行政区)", area
            ):
                raise ValueError("Unexpected address detail")
    print(f"Archive checked: {len(ids)} runs")


if __name__ == "__main__":
    with open(JSON_FILE, encoding="utf8") as file:
        data = json.load(file)
    before = json.loads(
        subprocess.check_output(["git", "show", "HEAD:data/activities.json"])
    )
    check_archive(data, before)
