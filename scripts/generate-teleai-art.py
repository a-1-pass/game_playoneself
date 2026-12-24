"""Generate one local raster asset with TeleAI Xing-Image2.0.

The API key is read only from TELEAI_API_KEY. Never embed it in client code or
pass it as a command-line argument. Example:
    TELEAI_API_KEY=... python scripts/generate-teleai-art.py \
        assets/title-landscape.png "prompt" 16 9 normal
"""

from __future__ import annotations

import os
from pathlib import Path
import sys
import time
import uuid

import requests

BASE = "https://api-maas.teleai.com.cn"
SUBMIT = f"{BASE}/aipaas/mllm/v1/aiGeneratedImage/multimodal"
QUERY = f"{BASE}/aipaas/lm/v1/asyncResult/query"
DOWNLOAD_PREFIX = f"{BASE}/aipaas-file/lm/"


def main() -> None:
    if len(sys.argv) < 5:
        raise SystemExit("usage: generate-teleai-art.py OUTPUT PROMPT WIDTH_RATIO HEIGHT_RATIO [QUALITY]")
    output = Path(sys.argv[1])
    prompt = sys.argv[2]
    ratio = [int(sys.argv[3]), int(sys.argv[4])]
    quality = sys.argv[5] if len(sys.argv) > 5 else "normal"
    key = os.environ.get("TELEAI_API_KEY", "").strip()
    if not key:
        raise SystemExit("TELEAI_API_KEY is required")

    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    app_id = os.environ.get("TELEAI_APP_ID", "").strip()
    if app_id:
        headers["X-APP-ID"] = app_id
    # The production gateway currently rejects UUID-length ids despite the
    # public 256-character documentation, so keep the id compact.
    seq_id = f"s{uuid.uuid4().hex[:20]}"
    payload = {
        "seq_id": seq_id,
        "task_id": 10001,
        "prompt": prompt,
        "batch_size": 1,
        "resolution_ratio": ratio,
        "return_mode": 1,
        "add_logo": False,
        "extra_message": [
            {"key": "quality", "value": quality},
            {"key": "task", "value": "t2i"},
        ],
    }
    response = requests.post(SUBMIT, headers=headers, json=payload, timeout=90)
    response.raise_for_status()
    result = response.json()
    if str(result.get("code")) != "10000" or result.get("flag") == 0:
        raise RuntimeError(f"TeleAI submit failed: {result}")

    deadline = time.monotonic() + 240
    while True:
        data = result.get("data") or {}
        status = data.get("status")
        if status == 2:
            break
        if status == 3:
            raise RuntimeError(f"TeleAI generation failed: {result.get('message', 'unknown error')}")
        if time.monotonic() >= deadline:
            raise TimeoutError("TeleAI generation timed out")
        time.sleep(3)
        query = requests.get(
            QUERY,
            headers=headers,
            params={"requestId": result.get("requestId") or result.get("seq_id") or seq_id},
            timeout=60,
        )
        query.raise_for_status()
        result = query.json()
        code = str(result.get("code", ""))
        if code == "990003":
            continue
        if code and code != "10000":
            raise RuntimeError(f"TeleAI query failed: {result}")

    images = (result.get("data") or {}).get("task_result", {}).get("out_image") or []
    if not images:
        raise RuntimeError("TeleAI returned no image")
    resource = images[0]
    url = resource if resource.startswith("http") else DOWNLOAD_PREFIX + resource.lstrip("/")
    image = requests.get(url, timeout=90)
    image.raise_for_status()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(image.content)
    print(f"generated {output} ({len(image.content)} bytes)")


if __name__ == "__main__":
    main()
