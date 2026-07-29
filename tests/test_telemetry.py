from app.services.telemetry import _trend


def test_live_trend_detects_rising_channel():
    assert _trend([2.0, 2.1, 2.2, 3.5, 3.8, 4.0]) == "rising"


def test_live_trend_stays_stable_with_short_history():
    assert _trend([2.0, 3.0, 4.0]) == "stable"
