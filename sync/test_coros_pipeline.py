"""Offline transport tests. No account credentials or live API needed."""

import asyncio
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import AsyncMock, patch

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
        if request.url.host == "storage.test":
            return httpx.Response(302, headers={"location": "https://cdn.test/run.fit"})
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


async def check_download_retry(folder):
    attempts = 0

    def handler(request):
        nonlocal attempts
        if request.url.host == "teamcnapi.coros.com":
            return httpx.Response(
                200, json={"data": {"fileUrl": "https://storage.test/run.fit"}}
            )
        assert "accesstoken" not in request.headers and "cookie" not in request.headers
        attempts += 1
        return httpx.Response(503 if attempts < 3 else 200, content=b"complete-fit")

    factory = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    async with factory(transport=transport) as client:
        coros = Coros("test", "test")
        coros.req = client
        with patch("coros.FOLDER_DICT", {"fit": folder}), patch(
            "coros.httpx.AsyncClient",
            side_effect=lambda **kw: factory(transport=transport, **kw),
        ), patch("coros.asyncio.sleep", new_callable=AsyncMock):
            await coros.download_activity("retry123", 100, "fit")
    assert attempts == 3
    assert Path(folder, "retry123.fit").read_bytes() == b"complete-fit"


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


async def check_pagination():
    async def query(pages):
        requested = []

        def handler(request):
            number = int(request.url.params["pageNumber"])
            requested.append(number)
            return httpx.Response(200, json=pages[number - 1])

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            coros = Coros("test", "test")
            coros.req = client
            rows = await coros.fetch_activity_ids_types(True)
        return rows, requested

    first = {
        "result": "0000",
        "data": {"dataList": [{"labelId": "123", "sportType": 100}]},
    }
    for end in ({"data": {}}, {"data": {"dataList": None}}, {"data": {"dataList": []}}):
        rows, requested = await query([first, end])
        assert rows == [["123", 100]] and requested == [1, 2]
    assert (await query([{"data": {"dataList": []}}]))[0] == []
    for pages, error in (
        ([{"data": {}}], TypeError),
        ([first, {"result": "401", "data": {}}], RuntimeError),
        ([{"result": "500", "data": {"dataList": []}}], RuntimeError),
        ([{"data": None}], TypeError),
    ):
        try:
            await query(pages)
        except error:
            pass
        else:
            raise AssertionError("Malformed response accepted as empty history")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        asyncio.run(check_download(folder))
        asyncio.run(check_download_retry(folder))
    asyncio.run(check_error())
    asyncio.run(check_pagination())
    start = datetime(2025, 7, 1, 12, tzinfo=UTC)
    end = datetime(2025, 7, 1, 13, tzinfo=UTC)
    with patch("tracks.utils.tf", None), patch(
        "tracks.utils.get_tz", return_value="America/New_York"
    ):
        local, _ = parse_datetime_to_local(start, end, (40, -74))
        assert local.hour == 8
    print("COROS transport and timezone checks passed")
