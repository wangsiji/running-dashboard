import datetime
import re

from polyline_processor import filter_out
from tracks import track_loader

from .db import Activity, init_db, update_or_create_activity

INDOOR = {"treadmill", "indoor", "indoor_running", "virtualrun", "virtual_run"}


def public_activity(record):
    """Project one raw row once, leaving the source intact."""
    row = record.copy()
    if (row.get("subtype") or "").lower() in INDOOR:
        row.update(subtype="indoor", location_country="", summary_polyline=None)
    else:
        parts = (row.get("location_country") or "").split(",")
        areas = [
            p.strip()
            for p in parts
            if re.fullmatch(
                r"[\u4e00-\u9fff]{1,14}(市|省|自治区|自治州|特别行政区)", p.strip()
            )
        ]
        row["location_country"] = ", ".join(dict.fromkeys(areas))
        row["summary_polyline"] = filter_out(row.get("summary_polyline"))
    return row


def merge_runs(previous, incoming):
    # Published rows may be absent from the local DB on a fresh Actions runner.
    by_id = {row["run_id"]: row for row in previous}
    by_id.update((row["run_id"], row) for row in incoming)
    rows = sorted(by_id.values(), key=lambda a: a["start_date_local"])
    last = None
    streak = 0
    for row in rows:
        day = datetime.date.fromisoformat(row["start_date_local"][:10])
        if day != last:
            streak = streak + 1 if last and (day - last).days == 1 else 1
        row["streak"] = streak
        last = day
    return rows


class Generator:
    def __init__(self, db_path):
        self.session = init_db(db_path)
        self.only_run = False

    def sync_from_data_dir(self, data_dir, file_suffix="gpx", activity_title_dict=None):
        tracks = track_loader.TrackLoader().load_tracks(
            data_dir, file_suffix=file_suffix, activity_title_dict=activity_title_dict
        )
        print(f"load {len(tracks)} tracks")
        for track in tracks:
            update_or_create_activity(
                self.session, track.to_namedtuple(run_from=file_suffix)
            )
        self.session.commit()
        return tracks

    def load(self, run_ids=None):
        query = self.session.query(Activity).filter(Activity.distance > 0.1)
        if self.only_run:
            query = query.filter(Activity.type == "Run")
        if run_ids is not None:
            query = query.filter(Activity.run_id.in_(run_ids))
        return merge_runs([], [public_activity(a.to_dict()) for a in query])
