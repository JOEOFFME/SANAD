from app.services.documents import checksum, extract_text, find_excerpts


def test_extract_plain_text_normalizes_spacing():
    content = b"""Inspection   procedure


Check the bearing temperature."""
    result = extract_text(content, ".txt")
    assert result == "Inspection procedure\n\nCheck the bearing temperature."


def test_find_excerpts_ranks_matching_sections():
    text = (
        "General maintenance schedule.\\n\\n"
        "Excessive vibration can be caused by loose mounting bolts. "
        "Stop and inspect the mounting.\\n\\n"
        "Oil replacement procedure."
    )
    excerpts = find_excerpts(text, "vibration excessive montage")
    assert excerpts
    assert "loose mounting bolts" in excerpts[0]


def test_checksum_is_stable_sha256():
    assert checksum(b"sanad") == checksum(b"sanad")
    assert len(checksum(b"sanad")) == 64
