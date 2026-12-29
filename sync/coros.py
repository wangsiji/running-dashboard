import argparse
import asyncio
import hashlib
import os
import re

import aiofiles
import httpx
from config import FOLDER_DICT, JSON_FILE, SQL_FILE
from synced_data_file_logger import load_synced_file_list

from utils import make_activities_file

COROS_URL_DICT = {
    "LOGIN_URL": "https://teamcnapi.coros.com/account/login",
    "DOWNLOAD_URL": "https://teamcnapi.coros.com/activity/detail/download",
    "ACTIVITY_LIST": "https://teamcnapi.coros.com/activity/query",
}

COROS_TYPE_DICT = {
    "gpx": 1,
    "fit": 4,
}


TIME_OUT = httpx.Timeout(240.0, connect=360.0)


class Coros:
    def __init__(self, account, password):
        self.account = account
        self.password = password
        self.headers = None
        self.req = None

    async def login(self):
        url = COROS_URL_DICT.get("LOGIN_URL")
        headers = {
            "authority": "teamcnapi.coros.com",
            "accept": "application/json, text/plain, */*",
            "accept-language": "zh-CN,zh;q=0.9",
            "content-type": "application/json;charset=UTF-8",
            "dnt": "1",
            "origin": "https://t.coros.com",
            "referer": "https://t.coros.com/",
            "sec-ch-ua": '"Chromium";v="122", "Not(A:Brand";v="24", "Google Chrome";v="122"',
            "sec-ch-ua-mobile": "?0",
            "sec-ch-ua-platform": '"macOS"',
            "sec-fetch-dest": "empty",
            "sec-fetch-mode": "cors",
            "sec-fetch-site": "same-site",
            "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        }
        data = {"account": self.account, "accountType": 2, "pwd": self.password}
        async with httpx.AsyncClient(timeout=TIME_OUT) as client:
            response = await client.post(url, json=data, headers=headers)
            response.raise_for_status()
            resp_json = response.json()
            access_token = resp_json.get("data", {}).get("accessToken")
            if not access_token:
                raise Exception(  # noqa: TRY002
                    "============Login failed! please check your account and password==========="
                )
            self.headers = {
                "accesstoken": access_token,
                "cookie": f"CPL-coros-region=2; CPL-coros-token={access_token}",
            }
            self.req = httpx.AsyncClient(timeout=TIME_OUT, headers=self.headers)

    async def init(self):
        await self.login()

    async def fetch_activity_ids_types(self, only_run):
        page_number = 1
        all_activities_ids_types = []

        mode_list_str = "100,101,102,103" if only_run else ""
        while True:
            url = f"{COROS_URL_DICT.get('ACTIVITY_LIST')}?&modeList={mode_list_str}&pageNumber={page_number}&size=20"
            response = await self.req.get(url)
            response.raise_for_status()
            data = response.json()
            result = data.get("result", data.get("code"))
            if result is not None and str(result) not in {"0", "0000", "200"}:
                raise RuntimeError(f"COROS activity query failed (code={result})")
            page = data.get("data")
            if not isinstance(page, dict):
                raise TypeError(
                    f"Unexpected COROS activity page (page={page_number}, "
                    f"data_type={type(page).__name__})"
                )
            activities = page.get("dataList")
            # The last page can omit dataList instead of returning an empty list.
            # API errors and malformed first pages must still fail visibly.
            if activities is None and page_number > 1:
                break
            if not isinstance(activities, list):
                raise TypeError(
                    f"Unexpected COROS activity list (page={page_number}, "
                    f"data_keys={','.join(sorted(page))}, "
                    f"list_type={type(activities).__name__})"
                )
            if not activities:
                break
            for activity in activities:
                label_id = activity["labelId"]
                sport_type = activity["sportType"]
                if label_id is None:
                    continue
                label_id = str(label_id)
                if not re.fullmatch(r"[0-9]+(?:_[A-Za-z0-9]+)?", label_id):
                    raise ValueError("Unexpected COROS activity ID")
                all_activities_ids_types.append([label_id, sport_type])

            page_number += 1

        return all_activities_ids_types

    async def download_activity(self, label_id, sport_type, file_type):
        if sport_type == 101 and file_type == "gpx":
            print(
                f"Sport type {sport_type} is not supported in {file_type} file. The activity will be ignored"
            )
            return None, None
        download_folder = FOLDER_DICT[file_type]
        download_url = (
            f"{COROS_URL_DICT.get('DOWNLOAD_URL')}?labelId={label_id}&sportType={sport_type}"
            f"&fileType={COROS_TYPE_DICT[file_type]}"
        )
        response = await self.req.post(download_url)
        response.raise_for_status()
        file_url = response.json().get("data", {}).get("fileUrl")
        if not file_url or not file_url.startswith("https://"):
            raise ValueError("Invalid COROS download metadata")
        fname = f"{label_id}.{file_type}"
        path = os.path.join(download_folder, fname)
        # A signed storage URL must not receive COROS account headers/cookies.
        async with httpx.AsyncClient(timeout=TIME_OUT) as client:
            for attempt in range(3):
                try:
                    async with client.stream(
                        "GET", file_url, follow_redirects=True
                    ) as response:
                        response.raise_for_status()
                        async with aiofiles.open(path + ".part", "wb") as f:
                            async for chunk in response.aiter_bytes():
                                await f.write(chunk)
                    os.replace(path + ".part", path)
                    break
                except httpx.HTTPError as error:
                    status = (
                        error.response.status_code
                        if isinstance(error, httpx.HTTPStatusError)
                        else None
                    )
                    transient = status is None or status in {408, 429} or status >= 500
                    if transient and attempt < 2:
                        await asyncio.sleep(2**attempt)
                        continue
                    detail = f"HTTP {status}" if status else type(error).__name__
                    raise RuntimeError(
                        f"Download failed for {label_id} ({detail})"
                    ) from None
        return label_id, fname


def get_downloaded_ids(folder, file_type):
    names = os.listdir(folder) + load_synced_file_list()
    return {
        name.split(".")[0].split("_")[0]
        for name in names
        if name.endswith("." + file_type)
    }


async def download_and_generate(account, password, only_run, file_type):
    folder = FOLDER_DICT[file_type]
    downloaded = get_downloaded_ids(folder, file_type)
    coros = Coros(account, password)
    await coros.init()
    try:
        activities = dict(await coros.fetch_activity_ids_types(only_run=only_run))
        pending = {key for key in activities if key.split("_")[0] not in downloaded}
        print(f"Found {len(activities)} activities, downloading {len(pending)}")
        downloads = await gather_with_concurrency(
            5, [coros.download_activity(i, activities[i], file_type) for i in pending]
        )
    finally:
        await coros.req.aclose()
    make_activities_file(SQL_FILE, folder, JSON_FILE, file_type, only_run=only_run)
    imported = set(load_synced_file_list())
    missing = [name for _, name in downloads if name and name not in imported]
    if missing:
        raise RuntimeError(
            f"{len(missing)} new files failed to import. Check distance and FIT/GPX parsing."
        )


async def gather_with_concurrency(n, tasks):
    semaphore = asyncio.Semaphore(n)

    async def sem_task(task):
        async with semaphore:
            return await task

    return await asyncio.gather(*(sem_task(task) for task in tasks))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("account", nargs="?", help="input coros account")

    parser.add_argument("password", nargs="?", help="input coros password")

    parser.add_argument(
        "--only-run",
        dest="only_run",
        action="store_true",
        help="if is only for running",
    )

    parser.add_argument(
        "--gpx",
        dest="download_file_type",
        action="store_const",
        const="gpx",
        default="fit",
        help="download GPX instead of FIT",
    )
    options = parser.parse_args()

    account = options.account or os.getenv("COROS_ACCOUNT")
    password = options.password or os.getenv("COROS_PASSWORD")
    if not account or not password:
        parser.error("Set COROS_ACCOUNT and COROS_PASSWORD")
    is_only_running = options.only_run
    file_type = options.download_file_type
    file_type = file_type if file_type in ["gpx", "fit"] else "fit"
    encrypted_pwd = hashlib.md5(password.encode()).hexdigest()

    asyncio.run(
        download_and_generate(account, encrypted_pwd, is_only_running, file_type)
    )
