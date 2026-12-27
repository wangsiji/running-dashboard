"""Offline checks for the public projection and incremental archive."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import polyline
from generator import Generator, merge_runs, public_activity
from generator.db import Activity
from polyline_processor import filter_out

from utils import make_activities_file


def test_routes():
    raw = polyline.encode([(0, i / 1000) for i in range(11)])
    assert filter_out(polyline.encode([(0, 0), (0, 0.0001)])) is None
    assert filter_out("") is None
    coords = polyline.decode(filter_out(raw))
    assert coords == [(0, i / 1000) for i in range(2, 9)]
    with patch("polyline_processor.IGNORE_POLYLINE", [(0, 0.005)]):
        assert len(polyline.decode(filter_out(raw))) == 2
    record = {
        "summary_polyline": raw,
        "location_country": "小区, 中山路, 大理市, 云南省, 中国",
    }
    assert public_activity(record)["location_country"] == "大理市, 云南省"
    assert record["summary_polyline"] == raw
    for subtype in ("indoor_running", "treadmill", "indoor"):
        hidden = public_activity(dict(record, subtype=subtype))
        assert not hidden["summary_polyline"] and not hidden["location_country"]


def test_archive(folder):
    sql = str(folder / "runs.db")
    db = Generator(sql)
    raw = polyline.encode([(0, i / 1000) for i in range(11)])
    db.session.add(
        Activity(
            run_id=2,
            start_date_local="2026-01-01 11:00:00",
            summary_polyline=raw,
            distance=1000,
            type="Run",
        )
    )
    db.session.commit()
    rows = db.load()
    assert rows == db.load()
    assert db.session.get(Activity, 2).summary_polyline == raw
    db.session.close()
    prior = {"run_id": 1, "start_date_local": "2025-12-31 23:00:00", "type": "Run"}
    same_day = {"run_id": 3, "start_date_local": "2026-01-01 18:00:00", "type": "Run"}
    combined = merge_runs([prior, same_day], rows + rows)
    assert [a["streak"] for a in combined] == [1, 2, 2]
    output = folder / "activities.json"
    output.write_text(json.dumps(combined))
    with patch("utils.JSON_FILE", str(output)), patch(
        "synced_data_file_logger.SYNCED_FILE", str(folder / "ids.json")
    ):
        for _ in range(2):
            make_activities_file(sql, str(folder), str(output), "fit", only_run=True)
            assert json.loads(output.read_text()) == combined


if __name__ == "__main__":
    with patch("polyline_processor.IGNORE_START_END_RANGE", 0.2), patch(
        "polyline_processor.IGNORE_RANGE", 0.2
    ):
        test_routes()
    with TemporaryDirectory() as tmp:
        test_archive(Path(tmp))
    print("公开轨迹和增量归档自检通过")
