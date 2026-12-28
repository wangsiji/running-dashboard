import json
from datetime import datetime
from pathlib import Path

import pytz
from config import JSON_FILE
from generator import Generator, merge_runs
from synced_data_file_logger import save_synced_data_file_list


def adjust_time(time, tz_name):
    tc_offset = datetime.now(pytz.timezone(tz_name)).utcoffset()
    return time + tc_offset


def adjust_time_to_utc(time, tz_name):
    tc_offset = datetime.now(pytz.timezone(tz_name)).utcoffset()
    return time - tc_offset


def adjust_timestamp_to_utc(timestamp, tz_name):
    tc_offset = datetime.now(pytz.timezone(tz_name)).utcoffset()
    delta = int(tc_offset.total_seconds())
    return int(timestamp) - delta


def to_date(ts):
    """
    Parse ISO format timestamp string to datetime object.
    Uses datetime.fromisoformat() for standard ISO format strings.
    Falls back to strptime for non-standard formats.
    """
    # Try fromisoformat first (Python 3.7+)
    try:
        return datetime.fromisoformat(ts)
    except ValueError:
        # Fallback to strptime for non-standard formats
        ts_fmts = ["%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M:%S.%f"]
        for ts_fmt in ts_fmts:
            try:
                # Legacy inputs can omit a timezone; keep their local wall time.
                return datetime.strptime(ts, ts_fmt)  # noqa: DTZ007
            except ValueError:
                pass
        raise ValueError(f"cannot parse timestamp {ts} into date")


def make_activities_file(
    sql_file,
    data_dir,
    json_file,
    file_suffix="gpx",
    activity_title_dict=None,
    only_run=False,
):
    generator = Generator(sql_file)
    # 只输出跑步：Generator.load() 会按 type == "Run" 过滤
    generator.only_run = only_run
    output = Path(json_file)
    incremental = output.resolve() == Path(JSON_FILE).resolve() and output.exists()
    previous = json.loads(output.read_text(encoding="utf8")) if incremental else []
    try:
        tracks = generator.sync_from_data_dir(
            data_dir, file_suffix=file_suffix, activity_title_dict=activity_title_dict
        )
        rows = generator.load([t.run_id for t in tracks] if incremental else None)
        if only_run:
            previous = [a for a in previous if a["type"] == "Run"]
        merged = merge_runs(previous, rows)
        write_json(output, merged)
        if output.resolve() == Path(JSON_FILE).resolve():
            save_synced_data_file_list([name for t in tracks for name in t.file_names])
    finally:
        generator.session.close()


def write_json(path, rows):
    temp = path.with_suffix(".json.tmp")
    temp.write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
        encoding="utf8",
    )
    temp.replace(path)
