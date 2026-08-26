from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )
    database_url: str
    app_name: str = "SANAD Industrie 4.0"
    app_environment: str = "development"
    app_version: str = "1.0.0"
    api_prefix: str = ""
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    auto_create_tables: bool = False
    document_storage_dir: Path = Path("data/documents")
    document_max_size_mb: int = Field(default=20, ge=1, le=100)
    telemetry_poll_interval: float = Field(default=2.0, ge=0.5, le=60)
    telemetry_history_points: int = Field(default=30, ge=5, le=500)
    sensor_silent_after_seconds: int = Field(default=10, ge=2, le=3600)
    telemetry_retention_days: int = Field(default=30, ge=1, le=3650)
    retention_batch_size: int = Field(default=10_000, ge=100, le=100_000)
    retention_run_interval_seconds: int = Field(default=86_400, ge=300, le=604_800)
    drift_detection_enabled: bool = True
    drift_min_points: int = Field(default=12, ge=6, le=100)
    drift_sample_points: int = Field(default=180, ge=20, le=2_000)
    drift_min_observation_seconds: int = Field(default=120, ge=10, le=86_400)
    drift_forecast_hours: int = Field(default=24, ge=1, le=720)
    drift_scan_interval_seconds: int = Field(default=60, ge=10, le=3_600)
    drift_confidence_threshold: float = Field(default=0.62, ge=0.3, le=0.95)
    drift_watch_confidence: float = Field(default=0.42, ge=0.2, le=0.9)
    auth_enabled: bool = True
    auth_secret_key: str = "development-only-change-me-12345678"
    auth_token_minutes: int = Field(default=480, ge=5, le=1440)
    auth_login_max_attempts: int = Field(default=5, ge=2, le=20)
    auth_login_window_seconds: int = Field(default=300, ge=30, le=3600)
    auth_login_lockout_seconds: int = Field(default=600, ge=30, le=86400)
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    openrouter_api_key: str
    agent_model_fast: str = "deepseek/deepseek-chat"
    agent_model_escalate: str = "anthropic/claude-opus-4.1"
    agent_enabled: bool = True
    agent_review_interval_minutes: int = Field(default=30, ge=5, le=1440)
    agent_supervisor_poll_seconds: int = Field(default=10, ge=2, le=300)
    agent_anomaly_cooldown_minutes: int = Field(default=30, ge=5, le=1440)
    agent_chart_window_hours: int = Field(default=24, ge=1, le=720)
    mqtt_broker_host: str = "localhost"
    mqtt_broker_port: int = Field(default=1883, ge=1, le=65535)
    mqtt_topic: str = "sensors/#"
    mqtt_subscriber_id: str = Field(
        default="sanad-primary", min_length=3, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$"
    )
    mqtt_heartbeat_interval_seconds: int = Field(default=5, ge=2, le=60)
    mqtt_max_payload_bytes: int = Field(default=65_536, ge=1_024, le=1_048_576)
    mqtt_future_tolerance_seconds: int = Field(default=300, ge=0, le=86_400)
    mqtt_keepalive_seconds: int = Field(default=60, ge=15, le=600)
    mqtt_username: str = "sanad_iot"
    mqtt_password: str = ""

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str) and not value.lstrip().startswith("["):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("auth_secret_key")
    @classmethod
    def validate_auth_secret(cls, value: str) -> str:
        if len(value) < 24:
            raise ValueError("AUTH_SECRET_KEY must contain at least 24 characters.")
        return value

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.drift_watch_confidence >= self.drift_confidence_threshold:
            raise ValueError(
                "DRIFT_WATCH_CONFIDENCE must be lower than "
                "DRIFT_CONFIDENCE_THRESHOLD."
            )
        if self.app_environment == "production":
            if not self.auth_enabled:
                raise ValueError("Production requires AUTH_ENABLED=true.")
            if self.auth_secret_key.startswith(
                ("development-only", "replace-with")
            ):
                raise ValueError(
                    "Production authentication requires a generated AUTH_SECRET_KEY."
                )
            if not self.mqtt_password or self.mqtt_password == "change_me":
                raise ValueError("Production requires a non-default MQTT_PASSWORD.")
        return self

    @property
    def document_max_size_bytes(self) -> int:
        return self.document_max_size_mb * 1024 * 1024

settings = Settings()
