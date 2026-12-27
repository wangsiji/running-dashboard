"""Assorted utility methods for use in creating posters."""

# Copyright 2016-2019 Florian Pigorsch & Contributors. All rights reserved.
#
# Use of this source code is governed by a MIT-style
# license that can be found in the LICENSE file.

import math
from datetime import UTC

import pytz
import s2sphere as s2

try:
    from tzfpy import get_tz

    tf = None
except ImportError:
    # tzfpy is not available, fallback to timezonefinder
    from timezonefinder import TimezoneFinder

    tf = TimezoneFinder()


from .xy import XY


# mercator projection
def latlng2xy(latlng: s2.LatLng) -> XY:
    return XY(lng2x(latlng.lng().degrees), lat2y(latlng.lat().degrees))


def lng2x(lng_deg: float) -> float:
    return lng_deg / 180 + 1


def lat2y(lat_deg: float) -> float:
    return 0.5 - math.log(math.tan(math.pi / 4 * (1 + lat_deg / 90))) / math.pi


def parse_datetime_to_local(start_time, end_time, point):
    zone_name = "Asia/Shanghai"
    if point:
        lat, lng = point
        try:
            zone_name = (
                tf.timezone_at(lng=lng, lat=lat) if tf else get_tz(lng=lng, lat=lat)
            ) or zone_name
        except (ValueError, RuntimeError):
            pass
    zone = pytz.timezone(zone_name)

    def local(value):
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.astimezone(zone)

    return local(start_time), local(end_time)


def get_normalized_sport_type(sport_type):
    if sport_type == "Run":
        return "running"
    elif sport_type == "Walk":
        return "walking"
    elif sport_type == "Ride":
        return "cycling"
    else:
        return sport_type
