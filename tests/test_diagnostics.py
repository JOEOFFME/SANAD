import pytest

from app import schemas
from app.config import settings
from app.services.diagnostics import DiagnosticModelUnavailable, diagnose


def test_diagnostic_refuses_to_answer_without_configured_model(monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "")
    payload = schemas.DiagnosticRequest(
        asset_id=1,
        query="Décrire le comportement observé",
    )

    with pytest.raises(
        DiagnosticModelUnavailable,
        match="modèle de diagnostic n'est pas configuré",
    ):
        diagnose(None, payload)
