"""Public route projection. Never write this geometry back to the source DB."""

import os
from itertools import groupby

import polyline
from haversine import haversine

# Invalid privacy settings should stop the export.
IGNORE_POLYLINE = polyline.decode(os.getenv("IGNORE_POLYLINE", ""))
IGNORE_RANGE = int(os.getenv("IGNORE_RANGE", "200")) / 1000
IGNORE_START_END_RANGE = int(os.getenv("IGNORE_START_END_RANGE", "200")) / 1000
if IGNORE_RANGE < 0 or IGNORE_START_END_RANGE < 0:
    raise ValueError("Privacy radii must be non-negative")


def filter_out(polyline_str):
    if not polyline_str:
        return None
    points = polyline.decode(polyline_str)
    if len(points) < 2:
        return None

    def visible(point):
        return (
            haversine(point, points[0]) >= IGNORE_START_END_RANGE
            and haversine(point, points[-1]) >= IGNORE_START_END_RANGE
            and all(haversine(point, p) >= IGNORE_RANGE for p in IGNORE_POLYLINE)
        )

    # A polyline cannot express gaps. Keep one uninterrupted segment so we
    # don't draw a straight line across a hidden zone when a route loops back.
    segments = (list(group) for show, group in groupby(points, visible) if show)
    route = max(segments, key=len, default=[])
    if len(route) < 2:
        return None
    sampled = [route[0]]
    for point in route[1:-1]:
        if haversine(sampled[-1], point) >= 0.012:
            sampled.append(point)
    sampled.append(route[-1])
    return polyline.encode(sampled)
