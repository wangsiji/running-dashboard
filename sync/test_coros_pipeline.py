"""Offline transport tests. No account credentials or live API needed."""

import asyncio
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

import httpx
from coros import Coros, get_downloaded_ids
from tracks.utils import parse_datetime_to_local


async def check_download(folder):
    def handler(request):
        if request.url.host == "teamcnapi.coros.com":
            assert request.headers["accesstoken"] == "test-token"
            return httpx.Response(
                200, json={"data": {"fileUrl": "https://storage.test/run.fit"}}
            )
        assert "accesstoken" not in request.headers
        assert "cookie" not in request.headers
        return httpx.Response(200, content=b"test-fit")

    factory = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    coros = Coros("test", "test")
    async with factory(
        transport=transport, headers={"accesstoken": "test-token"}
    ) as client:
        coros.req = client
        with patch("coros.FOLDER_DICT", {"fit": folder}), patch(
            "coros.httpx.AsyncClient",
            side_effect=lambda **kw: factory(transport=transport, **kw),
        ):
            assert await coros.download_activity("123_abcd", 100, "fit") == (
                "123_abcd",
                "123_abcd.fit",
            )
    assert Path(folder, "123_abcd.fit").read_bytes() == b"test-fit"
    with patch("coros.load_synced_file_list", return_value=["456_efgh.fit"]):
        assert get_downloaded_ids(folder, "fit") == {"123", "456"}


async def check_error():
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda req: httpx.Response(500))
    ) as client:
        coros = Coros("test", "test")
        coros.req = client
        try:
            await coros.fetch_activity_ids_types(True)
        except httpx.HTTPStatusError:
            pass
        else:
            raise AssertionError("API failure accepted as an empty history")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        asyncio.run(check_download(folder))
    asyncio.run(check_error())
    start = datetime(2025, 7, 1, 12, tzinfo=UTC)
    end = datetime(2025, 7, 1, 13, tzinfo=UTC)
    with patch("tracks.utils.tf", None), patch(
        "tracks.utils.get_tz", return_value="America/New_York"
    ):
        local, _ = parse_datetime_to_local(start, end, (40, -74))
        assert local.hour == 8
    print("COROS transport and timezone checks passed")
