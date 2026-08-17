"""Measure SANAD API latency against a running backend."""

from __future__ import annotations

import argparse
import json
import os
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx


DEFAULT_PATHS = (
    "/auth/config",
    "/ready",
    "/assets",
    "/analytics/overview",
    "/sensors/scan",
)


def percentile(values: list[float], ratio: float) -> float:
    ordered = sorted(values)
    index = max(0, min(len(ordered) - 1, int(len(ordered) * ratio) - 1))
    return ordered[index]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--samples", type=int, default=25)
    parser.add_argument("--username", default=os.getenv("SANAD_BENCHMARK_USERNAME", "admin"))
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.samples < 3:
        parser.error("--samples must be at least 3")

    password = os.getenv("SANAD_BENCHMARK_PASSWORD", "")
    with httpx.Client(base_url=args.base_url, timeout=30) as client:
        config = client.get("/auth/config")
        config.raise_for_status()
        if config.json()["enabled"]:
            if not password:
                parser.error(
                    "Set SANAD_BENCHMARK_PASSWORD when authentication is enabled."
                )
            login = client.post(
                "/auth/login",
                json={"username": args.username, "password": password},
            )
            login.raise_for_status()
            client.headers["Authorization"] = f"Bearer {login.json()['access_token']}"

        endpoints = []
        for path in DEFAULT_PATHS:
            for _ in range(2):
                client.get(path).raise_for_status()
            durations: list[float] = []
            app_durations: list[float] = []
            response_size = 0
            status_code = 0
            for _ in range(args.samples):
                started_at = time.perf_counter()
                response = client.get(path)
                durations.append((time.perf_counter() - started_at) * 1_000)
                response.raise_for_status()
                status_code = response.status_code
                response_size = len(response.content)
                timing = response.headers.get("server-timing", "")
                if "dur=" in timing:
                    try:
                        app_durations.append(float(timing.rsplit("dur=", 1)[1]))
                    except ValueError:
                        pass
            endpoints.append(
                {
                    "path": path,
                    "status": status_code,
                    "response_bytes": response_size,
                    "median_ms": round(statistics.median(durations), 2),
                    "p95_ms": round(percentile(durations, 0.95), 2),
                    "max_ms": round(max(durations), 2),
                    "server_median_ms": (
                        round(statistics.median(app_durations), 2)
                        if app_durations
                        else None
                    ),
                }
            )

    result = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": args.base_url,
        "samples_per_endpoint": args.samples,
        "endpoints": endpoints,
    }
    rendered = json.dumps(result, ensure_ascii=False, indent=2)
    print(rendered)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(f"{rendered}\n", encoding="utf-8")


if __name__ == "__main__":
    main()
