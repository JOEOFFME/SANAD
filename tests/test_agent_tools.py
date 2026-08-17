from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.agents import engine
from app.agents.engine import AgentModelUnavailable, _require_evidence_consistency
from app.agents.tools import summarize_series


def test_summarize_series_detects_rising_out_of_range_trend():
    started = datetime(2026, 8, 3, 8, tzinfo=timezone.utc)
    timestamps = [started + timedelta(hours=index) for index in range(4)]

    summary = summarize_series(
        [2.1, 2.6, 3.4, 5.2],
        timestamps,
        (1.0, 4.0),
    )

    assert summary["count"] == 4
    assert summary["trend"] == "rising"
    assert summary["out_of_range_points"] == 1
    assert summary["latest"] == 5.2
    assert summary["slope_per_hour"] > 0


def test_summarize_series_handles_empty_channel():
    assert summarize_series([], [], (0.0, 1.0)) == {"count": 0}


def test_model_cannot_downgrade_deterministic_risk():
    with pytest.raises(AgentModelUnavailable):
        _require_evidence_consistency(
            {"severity": "normal"},
            "warning",
        )

    _require_evidence_consistency({"severity": "critical"}, "warning")

    with pytest.raises(AgentModelUnavailable):
        _require_evidence_consistency(
            {
                "severity": "warning",
                "summary": "L'actif est actuellement en état nominal malgré le silence.",
            },
            "warning",
        )


def test_model_context_keeps_chart_statistics_without_raw_samples():
    evidence = {
        "analyze_sensor_chart": {
            "asset": "HP400",
            "channels": {
                "vibration": {
                    "count": 500,
                    "latest": 4.2,
                    "trend": "rising",
                    "samples": [{"timestamp": "2026-08-03T08:00:00Z", "value": 4.2}],
                }
            },
        },
        "inspect_incidents": {"open_count": 1},
    }

    compact = engine._compact_evidence_for_model(evidence)

    vibration = compact["analyze_sensor_chart"]["channels"]["vibration"]
    assert vibration == {"count": 500, "latest": 4.2, "trend": "rising"}
    assert evidence["analyze_sensor_chart"]["channels"]["vibration"]["samples"]
    assert compact["inspect_incidents"] == {"open_count": 1}


def test_model_call_retries_temporary_rate_limit(monkeypatch):
    request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    responses = iter(
        [
            httpx.Response(
                429,
                headers={"Retry-After": "0"},
                json={"error": {"message": "Please try again in 0s."}},
                request=request,
            ),
            httpx.Response(
                200,
                json={"choices": [{"message": {"content": "{}"}}]},
                request=request,
            ),
        ]
    )
    delays = []
    monkeypatch.setattr(engine.httpx, "post", lambda *args, **kwargs: next(responses))
    monkeypatch.setattr(engine.time, "sleep", delays.append)

    result = engine._groq_completion([], [])

    assert result == {"content": "{}"}
    assert delays == [0.25]


def test_final_model_call_uses_json_object_mode_without_tools(monkeypatch):
    request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    captured = {}

    def fake_post(*args, **kwargs):
        captured.update(kwargs["json"])
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"severity":"normal"}'}}]},
            request=request,
        )

    monkeypatch.setattr(engine.httpx, "post", fake_post)

    engine._groq_completion([], [], json_mode=True)

    assert captured["response_format"] == {"type": "json_object"}
    assert "tools" not in captured
    assert "tool_choice" not in captured


def test_background_telemetry_gap_does_not_require_model_reasoning():
    evidence = {
        "latest_telemetry": {
            "channel_count": 3,
            "silent_count": 3,
            "missing_channel_count": 0,
            "anomaly_count": 0,
            "cascade_risk": False,
        },
        "inspect_incidents": {"open_count": 0},
    }

    assert engine._is_telemetry_gap_only("anomaly", evidence)
    assert not engine._is_telemetry_gap_only("manual", evidence)

    evidence["latest_telemetry"]["anomaly_count"] = 1
    assert not engine._is_telemetry_gap_only("anomaly", evidence)
